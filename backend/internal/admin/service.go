package admin

import (
	"context"
	"errors"
	"reflect"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"sharedspace/internal/access"
	"sharedspace/internal/apperror"
	"sharedspace/internal/auth"
	"sharedspace/internal/database"
	"sharedspace/internal/files"
)

type Service struct {
	db     *pgxpool.Pool
	files  *files.Service
	mail   feedbackSender
	appURL string
}

func NewService(db *pgxpool.Pool, fileService *files.Service) *Service {
	return &Service{db: db, files: fileService}
}

type rowQuerier interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

type querier interface {
	rowQuerier
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

func activeAdmin(ctx context.Context, db rowQuerier, id string) (string, error) {
	var username string
	err := db.QueryRow(ctx, `SELECT username FROM users WHERE id = $1 AND activated AND role = $2`, id, access.AccountRoleAdmin).Scan(&username)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", apperror.Forbidden("требуется роль администратора")
	}
	if err != nil {
		return "", apperror.WrapInternal("проверка роли администратора", err)
	}
	return username, nil
}

func (s *Service) beginMutation(ctx context.Context, actor string) (pgx.Tx, string, error) {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return nil, "", apperror.WrapInternal("начало транзакции", err)
	}
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(73421, 18)`); err != nil {
		_ = tx.Rollback(ctx)
		return nil, "", apperror.WrapInternal("блокировка административных изменений", err)
	}
	username, err := activeAdmin(ctx, tx, actor)
	if err != nil {
		_ = tx.Rollback(ctx)
		return nil, "", err
	}
	return tx, username, nil
}

func commitAudit(ctx context.Context, tx pgx.Tx, actor, username, action, target string, details any) error {
	if _, err := tx.Exec(ctx, `INSERT INTO admin_audit(actor_id, actor_username, action, target_id, details)
		VALUES ($1, $2, $3, $4, $5)`, actor, username, action, target, details); err != nil {
		return apperror.WrapInternal("запись в журнал действий", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return apperror.WrapInternal("сохранение административного изменения", err)
	}
	return nil
}

var accountEmailPattern = regexp.MustCompile(`^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$`)

func optionalName(value *string) *string {
	if value == nil {
		return nil
	}
	name := strings.TrimSpace(*value)
	if name == "" {
		return nil
	}
	return &name
}

func validateSettings(before, settings AccountSettings) (AccountSettings, error) {
	if before.Username != settings.Username {
		settings.Username = strings.TrimSpace(settings.Username)
	}
	if before.Email != settings.Email {
		settings.Email = strings.ToLower(strings.TrimSpace(settings.Email))
	}
	if !reflect.DeepEqual(before.FirstName, settings.FirstName) {
		settings.FirstName = optionalName(settings.FirstName)
	}
	if !reflect.DeepEqual(before.SecondName, settings.SecondName) {
		settings.SecondName = optionalName(settings.SecondName)
	}
	if settings.Username == "" || utf8.RuneCountInString(settings.Username) > 50 {
		return AccountSettings{}, apperror.Validation("укажите логин длиной от 1 до 50 символов")
	}
	for _, name := range []*string{settings.FirstName, settings.SecondName} {
		if name != nil && utf8.RuneCountInString(*name) > 50 {
			return AccountSettings{}, apperror.Validation("имя и фамилия должны содержать не более 50 символов")
		}
	}
	if before.Email != settings.Email && (len(settings.Email) > 255 || !accountEmailPattern.MatchString(settings.Email)) {
		return AccountSettings{}, apperror.Validation("некорректный формат email")
	}
	switch settings.Role {
	case access.AccountRoleCommon, access.AccountRolePremium, access.AccountRoleAdmin:
	default:
		return AccountSettings{}, apperror.Validation("неизвестная роль")
	}
	if settings.StorageQuota < 0 || settings.ShareLinksQuota < 0 || settings.SharedDirsQuota < 0 {
		return AccountSettings{}, apperror.Validation("квоты должны быть неотрицательными")
	}
	return settings, nil
}

func (s *Service) updateAccount(ctx context.Context, actor, target string, request AccountUpdate) (Account, error) {
	if !request.Confirmed {
		return Account{}, apperror.Validation("подтвердите изменение аккаунта")
	}
	next, err := validateSettings(request.Before, request.After)
	if err != nil {
		return Account{}, err
	}
	tx, username, err := s.beginMutation(ctx, actor)
	if err != nil {
		return Account{}, err
	}
	defer tx.Rollback(ctx)
	account, err := readAccount(tx.QueryRow(ctx, `SELECT `+accountColumns+` FROM users WHERE id = $1 FOR UPDATE`, target))
	if err != nil {
		return Account{}, accountError(err)
	}
	before := account.AccountSettings
	if !reflect.DeepEqual(before, request.Before) {
		return Account{}, apperror.Conflict("аккаунт изменился, обновите список и повторите подтверждение")
	}
	if reflect.DeepEqual(before, next) {
		return account, nil
	}
	if before.Role != next.Role && account.EffectiveRole != before.Role {
		return Account{}, apperror.Conflict("перед изменением базовой роли отзовите подписку")
	}
	if before.Activated && before.Role == access.AccountRoleAdmin && (!next.Activated || next.Role != access.AccountRoleAdmin) {
		var otherAdmin bool
		err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE activated AND role = $1 AND id <> $2)`,
			access.AccountRoleAdmin, target).Scan(&otherAdmin)
		if err != nil {
			return Account{}, apperror.WrapInternal("проверка других администраторов", err)
		}
		if !otherAdmin {
			return Account{}, apperror.Conflict("должен остаться хотя бы один активированный администратор")
		}
	}
	_, err = tx.Exec(ctx, `UPDATE users SET username = $2, first_name = $3, second_name = $4,
		email = $5, role = $6, activated = $7, storage_quota = $8, share_links_quota = $9, shared_dirs_quota = $10,
		updated_at = clock_timestamp() WHERE id = $1`,
		target, next.Username, next.FirstName, next.SecondName, next.Email, next.Role, next.Activated,
		next.StorageQuota, next.ShareLinksQuota, next.SharedDirsQuota)
	if err != nil {
		var pgError *pgconn.PgError
		if errors.As(err, &pgError) && pgError.Code == "23505" {
			return Account{}, apperror.Conflict("логин или email уже занят")
		}
		return Account{}, accountError(err)
	}
	account, err = readAccount(tx.QueryRow(ctx, `SELECT `+accountColumns+` FROM users WHERE id=$1`, target))
	if err != nil {
		return Account{}, accountError(err)
	}
	if before.Email != next.Email || before.Activated != next.Activated {
		repo := auth.NewRepository()
		if err := repo.RevokeAllRefreshTokensForUser(ctx, tx, target); err != nil {
			return Account{}, apperror.WrapInternal("отзыв сессий аккаунта", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE email_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, target); err != nil {
			return Account{}, apperror.WrapInternal("отзыв ссылок подтверждения и восстановления аккаунта", err)
		}
	}
	err = commitAudit(ctx, tx, actor, username, "account_update", target, AccountUpdate{Before: before, After: account.AccountSettings, Confirmed: true})
	return account, err
}

func (s *Service) fileContent(ctx context.Context, owner, directory, fileID, mode string) (files.ModerationContent, error) {
	tx, err := s.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return files.ModerationContent{}, apperror.WrapInternal("чтение файла", err)
	}
	defer tx.Rollback(ctx)
	if _, err := browsePath(ctx, tx, owner, directory, mode, fileID); err != nil {
		return files.ModerationContent{}, err
	}
	return s.files.ContentForModeration(ctx, tx, directory, fileID)
}

func (s *Service) deleteFile(ctx context.Context, actor, owner, fileID string, request FileRemoval) error {
	reason := strings.TrimSpace(request.Reason)
	if !request.Confirmed || reason == "" || utf8.RuneCountInString(reason) > 500 || request.UpdatedAt.IsZero() {
		return apperror.Validation("подтвердите удаление и укажите причину длиной от 1 до 500 символов")
	}
	tx, username, err := s.beginMutation(ctx, actor)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := database.LockDirectoryTopology(ctx, tx); err != nil {
		return apperror.WrapInternal("блокировка дерева директорий", err)
	}
	path, err := directoryPath(ctx, tx, owner, request.DirectoryID)
	if err != nil {
		return err
	}
	file, err := s.files.DeleteForModeration(ctx, tx, fileID, request.DirectoryID, request.UpdatedAt)
	if err != nil {
		return err
	}
	err = commitAudit(ctx, tx, actor, username, "file_delete", fileID, map[string]any{
		"reason": reason, "path": path, "name": file.Name, "file_owner_id": file.OwnerID, "root_owner_id": owner,
	})
	if err != nil {
		return err
	}
	s.files.CleanupModeratedObjects(ctx, file.ObjectKeys)
	return nil
}

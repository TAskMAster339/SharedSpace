package users

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
)

var errThemeUnavailable = errors.New("theme unavailable")

type Repository struct{}

func NewRepository() *Repository {
	return &Repository{}
}

func (r *Repository) FindUserByID(ctx context.Context, db dbTX, userID string) (record, error) {
	var user record
	err := db.QueryRow(ctx, `
		SELECT id, username, coalesce(first_name,''), coalesce(second_name,''), email, password_hash, storage_quota, storage_used, shared_dirs_count, shared_dirs_quota, share_links_count, share_links_quota, activated, created_at, role IN ('premium','admin'), theme, theme_access
		FROM account_profiles
		WHERE id = $1
	`, userID).Scan(&user.ID, &user.Username, &user.FirstName, &user.SecondName, &user.Email, &user.PasswordHash, &user.StorageQuota, &user.StorageUsed, &user.SharedDirsCount, &user.SharedDirsQuota, &user.ShareLinksCount, &user.ShareLinksQuota, &user.Activated, &user.CreatedAt, &user.Premium, &user.Theme, &user.ThemeAccess)
	if err != nil {
		return record{}, err
	}
	return user, nil
}

func (r *Repository) FindUserByEmail(ctx context.Context, db dbTX, email string) (record, error) {
	var user record
	err := db.QueryRow(ctx, `
		SELECT id, username, coalesce(first_name,''), coalesce(second_name,''), email, password_hash, storage_quota, storage_used, shared_dirs_count, shared_dirs_quota, share_links_count, share_links_quota, activated, created_at
		FROM effective_users
		WHERE email = $1
		LIMIT 1
	`, email).Scan(&user.ID, &user.Username, &user.FirstName, &user.SecondName, &user.Email, &user.PasswordHash, &user.StorageQuota, &user.StorageUsed, &user.SharedDirsCount, &user.SharedDirsQuota, &user.ShareLinksCount, &user.ShareLinksQuota, &user.Activated, &user.CreatedAt)
	if err != nil {
		return record{}, err
	}
	return user, nil
}

func (r *Repository) FindUserByUsername(ctx context.Context, db dbTX, username string) (record, error) {
	var user record
	err := db.QueryRow(ctx, `
		SELECT id, username, coalesce(first_name,''), coalesce(second_name,''), email, password_hash, storage_quota, storage_used, shared_dirs_count, shared_dirs_quota, share_links_count, share_links_quota, activated, created_at
		FROM effective_users
		WHERE username = $1
		LIMIT 1
	`, username).Scan(&user.ID, &user.Username, &user.FirstName, &user.SecondName, &user.Email, &user.PasswordHash, &user.StorageQuota, &user.StorageUsed, &user.SharedDirsCount, &user.SharedDirsQuota, &user.ShareLinksCount, &user.ShareLinksQuota, &user.Activated, &user.CreatedAt)
	if err != nil {
		return record{}, err
	}
	return user, nil
}

func (r *Repository) UpdateUserProfile(ctx context.Context, db dbTX, userID string, input UpdateProfileInput) (record, error) {
	tag, err := db.Exec(ctx, `
		UPDATE users
		SET
			theme_id = coalesce($5::text, theme_id),
			username = CASE WHEN $2::text IS NULL THEN username ELSE $2 END,
			first_name = CASE WHEN $3::text IS NULL THEN first_name ELSE $3 END,
			second_name = CASE WHEN $4::text IS NULL THEN second_name ELSE $4 END,
			updated_at = now()
		WHERE id = $1 AND ($5::text IS NULL OR EXISTS (
			SELECT FROM interface_themes t JOIN effective_users u ON u.id = $1
			WHERE t.id = $5 AND t.visible AND (NOT t.premium_only OR u.role IN ('premium','admin'))
		))
		`, userID, input.Username, input.FirstName, input.SecondName, input.Theme)
	if err != nil {
		return record{}, err
	}
	if tag.RowsAffected() == 0 && input.Theme != nil {
		return record{}, errThemeUnavailable
	}
	return r.FindUserByID(ctx, db, userID)
}

func (r *Repository) UpdateUserPassword(ctx context.Context, db dbTX, userID, passwordHash string) error {
	_, err := db.Exec(ctx, `UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1`, userID, passwordHash)
	return err
}

func (r *Repository) LoadRefreshToken(ctx context.Context, db dbTX, rawToken string) (refreshTokenRecord, error) {
	var token refreshTokenRecord
	err := db.QueryRow(ctx, `
		SELECT user_id, expires_at, revoked_at
		FROM refresh_tokens
		WHERE token_hash = $1
		FOR UPDATE
	`, hashToken(rawToken)).Scan(&token.UserID, &token.ExpiresAt, &token.RevokedAt)
	if err != nil {
		return refreshTokenRecord{}, err
	}
	return token, nil
}

func (r *Repository) RevokeAllRefreshTokensExcept(ctx context.Context, db dbTX, userID, exceptRawToken string) error {
	_, err := db.Exec(ctx, `
		UPDATE refresh_tokens
		SET revoked_at = now()
		WHERE user_id = $1 AND token_hash <> $2 AND revoked_at IS NULL
	`, userID, hashToken(exceptRawToken))
	return err
}

func (r *Repository) SearchUsers(ctx context.Context, db dbTX, requesterID, query string, limit int) ([]record, error) {
	rows, err := db.Query(ctx, `
		SELECT id, username, coalesce(first_name,''), coalesce(second_name,''), email, password_hash, storage_quota, storage_used, shared_dirs_count, shared_dirs_quota, share_links_count, share_links_quota, activated, created_at
		FROM effective_users
		WHERE id <> $1
		  AND (username ILIKE '%' || $2 || '%' OR email ILIKE '%' || $2 || '%')
		ORDER BY username ASC
		LIMIT $3
	`, requesterID, query, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	users := make([]record, 0, limit)
	for rows.Next() {
		var user record
		if err := rows.Scan(&user.ID, &user.Username, &user.FirstName, &user.SecondName, &user.Email, &user.PasswordHash, &user.StorageQuota, &user.StorageUsed, &user.SharedDirsCount, &user.SharedDirsQuota, &user.ShareLinksCount, &user.ShareLinksQuota, &user.Activated, &user.CreatedAt); err != nil {
			return nil, err
		}
		users = append(users, user)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return users, nil
}

func (r *Repository) DeleteUserAndRelatedData(ctx context.Context, db dbTX, userID string) error {
	_, err := db.Exec(ctx, `DELETE FROM users WHERE id = $1`, userID)
	return err
}

func (r *Repository) RecalcSharedDirsCount(ctx context.Context, db dbTX, userID string) error {
	_, err := db.Exec(ctx, `
		UPDATE users SET shared_dirs_count = (
			SELECT COUNT(*) FROM shared_directories sd
			JOIN directories d ON d.id = sd.directory_id
			WHERE sd.owner_id = $1 AND d.deleted_at IS NULL
		), updated_at = now() WHERE id = $1
	`, userID)
	return err
}

func hashToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

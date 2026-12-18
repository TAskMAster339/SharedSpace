package files

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"sharedspace/internal/access"
	"sharedspace/internal/apperror"
	"sharedspace/internal/database"
	"sharedspace/internal/jobqueue"
	"sharedspace/internal/sharelinks"
)

const maxFileSize = 512 * 1024 * 1024

type Service struct {
	beginTx       beginTxFunc
	db            dbTX
	repo          RepositoryInterface
	storage       StorageClient
	tmpStorage    StorageClient
	accessChecker access.AccessChecker
	shareLinkRepo *sharelinks.Repository
	mediaQueue    *jobqueue.Queue
	mediaLimits   mediaLimits
}

func NewService(pool *pgxpool.Pool, repo RepositoryInterface, storage, tmpStorage StorageClient, accessChecker access.AccessChecker, shareLinkRepo *sharelinks.Repository) *Service {
	beginTx := func(ctx context.Context, opts pgx.TxOptions) (transaction, error) {
		tx, err := pool.BeginTx(ctx, opts)
		if err != nil {
			return nil, err
		}
		return txWrapper{Tx: tx}, nil
	}
	return &Service{beginTx: beginTx, db: pool, repo: repo, storage: storage, tmpStorage: tmpStorage, accessChecker: accessChecker, shareLinkRepo: shareLinkRepo}
}

func uploadTooLarge(message string) error {
	return apperror.New(message, "upload_too_large", http.StatusRequestEntityTooLarge)
}

func (s *Service) Upload(ctx context.Context, userID, directoryID string, uploads []FileUpload) (UploadFilesResponse, error) {
	if len(uploads) == 0 {
		return UploadFilesResponse{}, apperror.Validation("требуется хотя бы один файл")
	}

	// проверка размеров и подсчёт суммарного объёма загрузки
	var totalSize int64
	for _, u := range uploads {
		if u.Size > maxFileSize {
			return UploadFilesResponse{}, uploadTooLarge(fmt.Sprintf("файл %q превышает максимальный размер 512 МиБ", u.Filename))
		}
		if u.Size > maxFileSize-totalSize {
			return UploadFilesResponse{}, uploadTooLarge("общий размер файлов в одной загрузке превышает 512 МиБ")
		}
		totalSize += u.Size
	}

	// проверяем доступ к директории
	ok, err := s.accessChecker.Can(ctx, userID, directoryID, access.ActionUpload)
	if err != nil {
		return UploadFilesResponse{}, err
	}
	if !ok {
		return UploadFilesResponse{}, apperror.Forbidden("доступ запрещён")
	}

	directory, err := s.repo.FindDirectoryByID(ctx, s.db, directoryID)
	if err != nil {
		return UploadFilesResponse{}, apperror.WrapInternal("поиск директории назначения", err)
	}
	var audioCovers [][]byte
	if directory.Purpose == "audio" || directory.Purpose == "video" {
		audioCovers = make([][]byte, len(uploads))
		uploads = append([]FileUpload(nil), uploads...)
		for i := range uploads {
			input, ok := uploads[i].Content.(io.ReadSeeker)
			if !ok {
				return UploadFilesResponse{}, apperror.Internal("загруженный файл не поддерживает перемотку")
			}
			info, err := probeMedia(ctx, input, directory.Purpose == "video")
			if err != nil {
				return UploadFilesResponse{}, err
			}
			if _, err := input.Seek(0, io.SeekStart); err != nil {
				return UploadFilesResponse{}, apperror.WrapInternal("подготовка загрузки аудиофайла", err)
			}
			uploads[i].MimeType = info.MIME
			audioCovers[i] = info.Cover
		}
	}

	if directory.Purpose == "image" {
		uploads = append([]FileUpload(nil), uploads...)
		for i := range uploads {
			input, ok := uploads[i].Content.(io.ReadSeeker)
			if !ok {
				return UploadFilesResponse{}, apperror.Internal("загруженный файл не поддерживает перемотку")
			}
			mimeType, err := inspectPhoto(input)
			if err != nil {
				return UploadFilesResponse{}, err
			}
			if _, err := input.Seek(0, io.SeekStart); err != nil {
				return UploadFilesResponse{}, apperror.WrapInternal("подготовка загрузки изображения", err)
			}
			uploads[i].MimeType = mimeType
		}
	}

	used, quota, err := s.repo.GetUserStorage(ctx, s.db, userID)
	if err != nil {
		return UploadFilesResponse{}, apperror.WrapInternal("получение данных о хранилище", err)
	}
	if totalSize > quota-used {
		return UploadFilesResponse{}, apperror.Validation("превышен лимит хранилища")
	}

	// грузим объекты в MinIO; ключи копим для отката
	uploadedKeys := make([]string, 0, len(uploads))
	records := make([]fileRecord, 0, len(uploads))
	for _, u := range uploads {
		objectKey := uuid.NewString()
		if err := s.storage.Upload(ctx, objectKey, u.Content, u.Size, u.MimeType); err != nil {
			s.cleanupObjects(uploadedKeys)
			return UploadFilesResponse{}, apperror.WrapInternal("загрузка в хранилище", err)
		}
		uploadedKeys = append(uploadedKeys, objectKey)
		records = append(records, fileRecord{
			DirectoryID: directoryID,
			OwnerID:     userID,
			Filename:    u.Filename,
			Extension:   u.Extension,
			MimeType:    u.MimeType,
			Size:        u.Size,
			ObjectKey:   objectKey,
		})
	}

	tx, err := s.beginTx(ctx, pgx.TxOptions{})
	if err != nil {
		s.cleanupObjects(uploadedKeys)
		return UploadFilesResponse{}, apperror.WrapInternal("начало транзакции", err)
	}
	defer tx.Rollback(ctx) // после Commit — no-op
	if err := database.LockDirectoryContents(ctx, tx); err != nil {
		s.cleanupObjects(uploadedKeys)
		return UploadFilesResponse{}, apperror.WrapInternal("блокировка дерева директорий", err)
	}

	used, quota, err = s.repo.GetUserStorage(ctx, tx, userID)
	if err != nil {
		s.cleanupObjects(uploadedKeys)
		return UploadFilesResponse{}, apperror.WrapInternal("получение данных о хранилище", err)
	}
	if totalSize > quota-used {
		s.cleanupObjects(uploadedKeys)
		return UploadFilesResponse{}, apperror.Validation("превышен лимит хранилища")
	}

	filesPerDir := make(map[string]int, len(records))
	results := make([]UploadResponse, 0, len(records))
	nextSuffix := make(map[string]int)
	for i, rec := range records {
		original := rec.Filename
		name, suffix, err := s.availableFilename(ctx, tx, rec.DirectoryID, original, "", nextSuffix[original], true)
		if err != nil {
			s.cleanupObjects(uploadedKeys)
			return UploadFilesResponse{}, err
		}
		nextSuffix[original] = suffix + 1
		rec.Filename = name
		saved, err := s.repo.Save(ctx, tx, rec)
		if err != nil {
			s.cleanupObjects(uploadedKeys)
			return UploadFilesResponse{}, apperror.WrapInternal("сохранение метаданных файла", err)
		}
		if audioCovers != nil && len(audioCovers[i]) > 0 {
			previewKey := previewPrefix + uuid.NewString() + ".jpg"
			uploadedKeys = append(uploadedKeys, previewKey)
			if err := s.saveAudioCover(ctx, tx, saved, previewKey, audioCovers[i]); err != nil {
				s.cleanupObjects(uploadedKeys)
				return UploadFilesResponse{}, err
			}
		}
		filesPerDir[rec.DirectoryID]++
		results = append(results, toUploadResponse(saved))
	}

	for dirID, count := range filesPerDir {
		if err := s.repo.IncrementFilesCount(ctx, tx, dirID, count); err != nil {
			s.cleanupObjects(uploadedKeys)
			return UploadFilesResponse{}, apperror.WrapInternal("обновление счётчика файлов", err)
		}
	}

	if err := s.repo.AddUserStorageUsed(ctx, tx, userID, totalSize); err != nil {
		s.cleanupObjects(uploadedKeys)
		return UploadFilesResponse{}, apperror.WrapInternal("обновление использованного объёма", err)
	}

	if err := tx.Commit(ctx); err != nil {
		s.cleanupObjects(uploadedKeys)
		return UploadFilesResponse{}, apperror.WrapInternal("сохранение загрузки файлов", err)
	}

	return UploadFilesResponse{Files: results}, nil
}

func (s *Service) GetMetadata(ctx context.Context, userID, fileID string) (FileMetadataResponse, error) {
	file, err := s.repo.FindByID(ctx, s.db, fileID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return FileMetadataResponse{}, apperror.NotFound("файл не найден")
		}
		return FileMetadataResponse{}, apperror.WrapInternal("поиск файла", err)
	}
	ok, err := s.accessChecker.Can(ctx, userID, file.DirectoryID, access.ActionView)
	if err != nil {
		return FileMetadataResponse{}, err
	}
	if !ok {
		return FileMetadataResponse{}, apperror.Forbidden("доступ запрещён")
	}

	links, err := s.repo.HasShareLinks(ctx, s.db, []string{file.ID})
	if err != nil {
		return FileMetadataResponse{}, apperror.WrapInternal("проверка общих ссылок", err)
	}
	response := toMetadataResponse(file, links[file.ID])
	response.OwnerUsername = file.OwnerUsername
	if file.CoverKey != "" {
		response.CoverURL, _ = s.storage.PresignedGetURL(ctx, file.CoverKey, time.Hour)
	}
	return response, nil
}

func (s *Service) GetContentURL(ctx context.Context, userID, fileID string) (FileContentResponse, error) {
	file, err := s.repo.FindByID(ctx, s.db, fileID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return FileContentResponse{}, apperror.NotFound("файл не найден")
		}
		return FileContentResponse{}, apperror.WrapInternal("поиск файла", err)
	}
	ok, err := s.accessChecker.Can(ctx, userID, file.DirectoryID, access.ActionDownload)
	if err != nil {
		return FileContentResponse{}, err
	}
	if !ok {
		return FileContentResponse{}, apperror.Forbidden("доступ запрещён")
	}

	url, err := s.storage.PresignedGetURL(ctx, file.ObjectKey, 24*time.Hour)
	if err != nil {
		return FileContentResponse{}, apperror.WrapInternal("генерация ссылки", err)
	}

	return FileContentResponse{URL: url}, nil
}

func (s *Service) GetRecent(ctx context.Context, userID string, limit int, cursor string) (RecentFilesResponse, error) {
	if limit == 0 {
		records, err := s.repo.FindRecentByUserID(ctx, s.db, userID, 0)
		if err != nil {
			return RecentFilesResponse{}, apperror.WrapInternal("получение списка недавних файлов", err)
		}
		files := s.enrichRecentWithShareLinks(ctx, records)
		return RecentFilesResponse{Files: files}, nil
	}

	var records []fileRecord
	var err error

	if cursor == "" {
		records, err = s.repo.FindRecentByUserID(ctx, s.db, userID, limit+1)
	} else {
		parts := strings.SplitN(cursor, "|", 2)
		if len(parts) != 2 {
			return RecentFilesResponse{}, apperror.Validation("некорректный курсор")
		}
		cursorTime, err := time.Parse(time.RFC3339Nano, parts[0])
		if err != nil {
			return RecentFilesResponse{}, apperror.Validation("некорректный курсор")
		}
		records, err = s.repo.FindRecentByUserIDAfterCursor(ctx, s.db, userID, cursorTime, parts[1], limit)
	}
	if err != nil {
		return RecentFilesResponse{}, apperror.WrapInternal("получение списка недавних файлов", err)
	}

	hasMore := len(records) > limit
	if hasMore {
		records = records[:limit]
	}

	files := s.enrichRecentWithShareLinks(ctx, records)

	resp := RecentFilesResponse{Files: files}

	if hasMore && len(records) > 0 {
		last := records[len(records)-1]
		nextCursor := last.UpdatedAt.UTC().Format(time.RFC3339Nano) + "|" + last.ID
		resp.NextCursor = &nextCursor
	}

	return resp, nil
}

func (s *Service) enrichRecentWithShareLinks(ctx context.Context, records []fileRecord) []FileMetadataResponse {
	if len(records) == 0 {
		return nil
	}

	fileIDs := make([]string, len(records))
	for i, rec := range records {
		fileIDs[i] = rec.ID
	}

	links, err := s.repo.HasShareLinks(ctx, s.db, fileIDs)
	if err != nil {
		files := make([]FileMetadataResponse, len(records))
		for i, rec := range records {
			files[i] = toMetadataResponse(rec, false)
		}
		return files
	}

	files := make([]FileMetadataResponse, len(records))
	for i, rec := range records {
		files[i] = toMetadataResponse(rec, links[rec.ID])
	}
	return files
}

func (s *Service) Update(ctx context.Context, userID, fileID string, req UpdateFileRequest) (FileMetadataResponse, error) {
	if req.Filename != nil {
		trimmed := strings.TrimSpace(*req.Filename)
		req.Filename = &trimmed
		if *req.Filename == "" {
			return FileMetadataResponse{}, apperror.Validation("имя файла не может быть пустым")
		}
	}

	if req.Filename == nil && req.ParentID == nil {
		return FileMetadataResponse{}, apperror.Validation("требуется хотя бы одно поле (filename или parent_id)")
	}

	file, err := s.repo.FindByID(ctx, s.db, fileID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return FileMetadataResponse{}, apperror.NotFound("файл не найден")
		}
		return FileMetadataResponse{}, apperror.WrapInternal("поиск файла", err)
	}

	// rename-only: check ActionRename; move: check ActionDelete
	checkAction := access.ActionRename
	if req.ParentID != nil {
		checkAction = access.ActionDelete
	}
	ok, err := s.accessChecker.Can(ctx, userID, file.DirectoryID, checkAction)
	if err != nil {
		return FileMetadataResponse{}, err
	}
	if !ok {
		return FileMetadataResponse{}, apperror.Forbidden("доступ запрещён")
	}

	var verifiedAudio audioInfo
	var verifiedMIME string
	targetParent := file.DirectoryID
	if req.ParentID != nil {
		targetParent = *req.ParentID
	}
	targetFilename := file.Filename
	if req.Filename != nil {
		targetFilename = *req.Filename
	}

	if req.ParentID != nil {
		directory, err := s.repo.FindDirectoryByID(ctx, s.db, *req.ParentID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return FileMetadataResponse{}, apperror.NotFound("целевая директория не найдена")
			}
			return FileMetadataResponse{}, apperror.WrapInternal("поиск целевой директории", err)
		}
		ok, err = s.accessChecker.Can(ctx, userID, *req.ParentID, access.ActionUpload)
		if err != nil {
			return FileMetadataResponse{}, err
		}
		if !ok {
			return FileMetadataResponse{}, apperror.Forbidden("доступ к целевой директории запрещён")
		}
		if directory.Purpose == "image" && targetParent != file.DirectoryID {
			verifiedMIME, err = s.inspectStoredPhoto(ctx, file.ObjectKey)
			if err != nil {
				return FileMetadataResponse{}, err
			}
		}

		if (directory.Purpose == "audio" || directory.Purpose == "video") && targetParent != file.DirectoryID {
			verifiedAudio, err = s.probeStoredMedia(ctx, file.ObjectKey, directory.Purpose == "video")
			verifiedMIME = verifiedAudio.MIME
			if err != nil {
				return FileMetadataResponse{}, err
			}
		}
	}

	tx, err := s.beginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return FileMetadataResponse{}, apperror.WrapInternal("начало транзакции", err)
	}
	defer tx.Rollback(ctx)
	if err := database.LockDirectoryContents(ctx, tx); err != nil {
		return FileMetadataResponse{}, apperror.WrapInternal("блокировка дерева директорий", err)
	}

	name, _, err := s.availableFilename(ctx, tx, targetParent, targetFilename, fileID, 1, req.RenameOnConflict && req.ParentID != nil)
	if err != nil {
		return FileMetadataResponse{}, err
	}
	if name != targetFilename || req.Filename != nil {
		req.Filename = &name
	}

	if verifiedMIME != "" && verifiedMIME != file.MimeType {
		tag, err := tx.Exec(ctx, `UPDATE files SET mime_type = $2 WHERE id = $1 AND object_key = $3`, file.ID, verifiedMIME, file.ObjectKey)
		if err != nil {
			return FileMetadataResponse{}, apperror.WrapInternal("обновление типа файла", err)
		}
		if tag.RowsAffected() == 0 {
			return FileMetadataResponse{}, apperror.Conflict("исходный файл изменился")
		}
	}

	updated, err := s.repo.MoveFile(ctx, tx, fileID, targetParent, req.Filename)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23514" && pgErr.ConstraintName == "files_photo_content" {
			return FileMetadataResponse{}, apperror.Validation("в папку «Картинки» можно перемещать только изображения JPEG, PNG, GIF и WebP")
		}
		return FileMetadataResponse{}, apperror.WrapInternal("перемещение файла", err)
	}
	if verifiedMIME != "" && updated.ObjectKey != file.ObjectKey {
		return FileMetadataResponse{}, apperror.Conflict("исходный файл изменился")
	}

	if len(verifiedAudio.Cover) > 0 {
		key := previewPrefix + uuid.NewString() + ".jpg"
		if err := s.saveAudioCover(ctx, tx, updated, key, verifiedAudio.Cover); err != nil {
			return FileMetadataResponse{}, err
		}
	}

	if file.OwnerID != userID && file.Filename != updated.Filename {
		if _, err := tx.Exec(ctx, "SELECT notify_user($1,'rename',$2,$3)", file.OwnerID, userID, fileID); err != nil {
			return FileMetadataResponse{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return FileMetadataResponse{}, apperror.WrapInternal("сохранение перемещения файла", err)
	}

	links, err := s.repo.HasShareLinks(ctx, s.db, []string{updated.ID})
	if err != nil {
		return FileMetadataResponse{}, apperror.WrapInternal("проверка общих ссылок", err)
	}
	return toMetadataResponse(updated, links[updated.ID]), nil
}

func (s *Service) availableFilename(ctx context.Context, tx dbTX, directoryID, original, excludeID string, firstSuffix int, rename bool) (string, int, error) {
	ext := filepath.Ext(original)
	if ext == original {
		ext = ""
	}
	base := []rune(strings.TrimSuffix(original, ext))
	for suffix := max(1, firstSuffix); ; suffix++ {
		name := original
		if suffix > 1 {
			ending := fmt.Sprintf(" (%d)%s", suffix, ext)
			room := 255 - len([]rune(ending))
			if room < 1 {
				return "", 0, apperror.Validation("расширение файла слишком длинное для подбора имени")
			}
			name = string(base[:min(len(base), room)]) + ending
		}
		_, err := s.repo.FindByFilenameAndDirectory(ctx, tx, name, directoryID, excludeID)
		if errors.Is(err, pgx.ErrNoRows) {
			return name, suffix, nil
		}
		if err != nil {
			return "", 0, apperror.WrapInternal("проверка дубликата имени", err)
		}
		if !rename {
			return "", 0, apperror.Conflict("файл с таким именем уже существует в целевой директории")
		}
	}
}

func (s *Service) cleanupObjects(keys []string) {
	if len(keys) == 0 {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	for _, k := range keys {
		if err := s.storage.Delete(ctx, k); err != nil {
			log.Printf("cleanup orphan object %s: %v", k, err)
		}
	}
}

func toUploadResponse(f fileRecord) UploadResponse {
	return UploadResponse{
		ID:          f.ID,
		Filename:    f.Filename,
		Extension:   f.Extension,
		MimeType:    f.MimeType,
		Size:        f.Size,
		DirectoryID: f.DirectoryID,
		OwnerID:     f.OwnerID,
		ObjectKey:   f.ObjectKey,
		CreatedAt:   f.CreatedAt,
		UpdatedAt:   f.UpdatedAt,
	}
}

func ExtractExtension(filename string) string {
	ext := filepath.Ext(filename)
	return strings.ToLower(strings.TrimPrefix(ext, "."))
}

func toMetadataResponse(f fileRecord, hasShareLinks bool) FileMetadataResponse {
	return FileMetadataResponse{
		ID:            f.ID,
		Filename:      f.Filename,
		Extension:     f.Extension,
		MimeType:      f.MimeType,
		Size:          f.Size,
		DirectoryID:   f.DirectoryID,
		OwnerID:       f.OwnerID,
		CreatedAt:     f.CreatedAt,
		UpdatedAt:     f.UpdatedAt,
		HasShareLinks: hasShareLinks,
	}
}

func (s *Service) SoftDelete(ctx context.Context, userID, fileID string) error {
	tx, file, err := s.beginAuthorizedRemoval(ctx, userID, fileID)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if file.DeletedAt != nil {
		return apperror.Validation("файл уже в корзине")
	}
	if err := s.repo.SoftDeleteFile(ctx, tx, fileID, time.Now().UTC()); err != nil {
		return apperror.WrapInternal("удаление файла в корзину", err)
	}
	if err := s.repo.IncrementFilesCount(ctx, tx, file.DirectoryID, -1); err != nil {
		return apperror.WrapInternal("обновление счётчика файлов", err)
	}

	if err := s.shareLinkRepo.SetActiveByFileIDs(ctx, tx, []string{fileID}, false); err != nil {
		return apperror.WrapInternal("деактивация ссылок файла", err)
	}

	if file.OwnerID != userID {
		if _, err := tx.Exec(ctx, "SELECT notify_user($1,'delete',$2,$3)", file.OwnerID, userID, fileID); err != nil {
			return err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return apperror.WrapInternal("сохранение изменения корзины", err)
	}
	return nil
}

func (s *Service) Restore(ctx context.Context, userID, fileID string) error {
	tx, file, err := s.beginAuthorizedRemoval(ctx, userID, fileID)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if file.DeletedAt == nil {
		return apperror.Validation("файл не находится в корзине")
	}

	dir, err := s.repo.FindDirectoryByIDAnyState(ctx, tx, file.DirectoryID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return apperror.Conflict("родительская директория не найдена")
		}
		return apperror.WrapInternal("поиск родительской директории", err)
	}
	if dir.DeletedAt != nil {
		return apperror.Conflict("сначала восстановите родительскую директорию")
	}

	if dir.Purpose == "image" {
		if _, err := s.inspectStoredPhoto(ctx, file.ObjectKey); err != nil {
			return err
		}
	}

	if dir.Purpose == "audio" || dir.Purpose == "video" {
		if _, err := s.probeStoredMedia(ctx, file.ObjectKey, dir.Purpose == "video"); err != nil {
			return err
		}
	}

	if err := s.repo.RestoreFile(ctx, tx, fileID); err != nil {
		return apperror.WrapInternal("восстановление файла", err)
	}
	if err := s.repo.IncrementFilesCount(ctx, tx, file.DirectoryID, +1); err != nil {
		return apperror.WrapInternal("обновление счётчика файлов", err)
	}
	if err := s.shareLinkRepo.SetActiveByFileIDs(ctx, tx, []string{fileID}, true); err != nil {
		return apperror.WrapInternal("активация ссылок файла", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return apperror.WrapInternal("сохранение изменения корзины", err)
	}
	return nil
}

func (s *Service) PermanentDelete(ctx context.Context, userID, fileID string) error {
	tx, file, err := s.beginAuthorizedRemoval(ctx, userID, fileID)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := s.deleteFileRecords(ctx, tx, file); err != nil {
		return err
	}

	if err := s.storage.Delete(ctx, file.ObjectKey); err != nil {
		return apperror.WrapInternal("удаление объекта из хранилища", err)
	}
	if file.OwnerID != userID && file.DeletedAt == nil {
		if _, err := tx.Exec(ctx, "SELECT notify_user($1,'delete',$2,$3)", file.OwnerID, userID, fileID); err != nil {
			return err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return apperror.WrapInternal("сохранение удаления", err)
	}
	return nil
}

func (s *Service) beginAuthorizedRemoval(ctx context.Context, userID, fileID string) (transaction, fileRecord, error) {
	before, err := s.repo.FindByIDAnyState(ctx, s.db, fileID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, fileRecord{}, apperror.NotFound("файл не найден")
		}
		return nil, fileRecord{}, apperror.WrapInternal("поиск файла", err)
	}
	ok, err := s.accessChecker.Can(ctx, userID, before.DirectoryID, access.ActionDelete)
	if err != nil {
		return nil, fileRecord{}, err
	}
	if !ok {
		return nil, fileRecord{}, apperror.Forbidden("доступ запрещён")
	}

	tx, err := s.beginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fileRecord{}, apperror.WrapInternal("начало транзакции", err)
	}
	if err := database.LockDirectoryContents(ctx, tx); err != nil {
		_ = tx.Rollback(ctx)
		return nil, fileRecord{}, apperror.WrapInternal("блокировка дерева директорий", err)
	}
	file, err := s.lockedRemovalFile(ctx, tx, fileID)
	if err != nil {
		_ = tx.Rollback(ctx)
		return nil, fileRecord{}, err
	}
	if file.DirectoryID != before.DirectoryID {
		_ = tx.Rollback(ctx)
		return nil, fileRecord{}, apperror.Conflict("файл перемещён, обновите список")
	}
	return tx, file, nil
}

func (s *Service) deleteFileRecords(ctx context.Context, tx dbTX, file fileRecord) error {
	if counts, err := s.shareLinkRepo.DeleteByFileIDs(ctx, tx, []string{file.ID}); err != nil {
		return apperror.WrapInternal("удаление ссылок файла", err)
	} else if err := s.shareLinkRepo.DecrementShareLinksCounts(ctx, tx, counts); err != nil {
		return apperror.WrapInternal("обновление счётчика ссылок", err)
	}

	if err := s.repo.HardDeleteFile(ctx, tx, file.ID); err != nil {
		return apperror.WrapInternal("удаление метаданных файла", err)
	}
	if err := s.repo.AddUserStorageUsed(ctx, tx, file.OwnerID, -file.Size); err != nil {
		return apperror.WrapInternal("обновление объёма", err)
	}
	if file.DeletedAt == nil {
		if err := s.repo.IncrementFilesCount(ctx, tx, file.DirectoryID, -1); err != nil {
			return apperror.WrapInternal("обновление счётчика файлов", err)
		}
	}

	return nil
}

func (s *Service) ListConversions(ctx context.Context, userID, fileID string) (ConversionsListResponse, error) {
	file, err := s.repo.FindByIDAnyState(ctx, s.db, fileID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ConversionsListResponse{}, apperror.NotFound("файл не найден")
		}
		return ConversionsListResponse{}, apperror.WrapInternal("поиск файла", err)
	}
	ok, err := s.accessChecker.Can(ctx, userID, file.DirectoryID, access.ActionView)
	if err != nil {
		return ConversionsListResponse{}, err
	}
	if !ok {
		return ConversionsListResponse{}, apperror.Forbidden("доступ запрещён")
	}

	records, err := s.repo.FindConversionsByFile(ctx, s.db, fileID)
	if err != nil {
		return ConversionsListResponse{}, apperror.WrapInternal("получение истории конверсий", err)
	}
	list := make([]ConversionResponse, 0, len(records))
	for _, r := range records {
		list = append(list, toConversionResponse(r))
	}
	return ConversionsListResponse{Conversions: list}, nil
}

func toConversionResponse(c conversionRecord) ConversionResponse {
	return ConversionResponse{
		ID:           c.ID,
		SourceFileID: c.SourceFileID,
		ResultFileID: c.ResultFileID,
		SourceFormat: c.SourceFormat,
		TargetFormat: c.TargetFormat,
		CreatedBy:    c.CreatedBy,
		CreatedAt:    c.CreatedAt,
	}
}

func (s *Service) saveAudioCover(ctx context.Context, tx dbTX, file fileRecord, key string, cover []byte) error {
	size := int64(len(cover))
	if err := s.storage.Upload(ctx, key, bytes.NewReader(cover), size, "image/jpeg"); err != nil {
		return apperror.WrapInternal("сохранение обложки трека", err)
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO file_previews (file_id, object_key, size, source_object_key)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (file_id) DO UPDATE
		SET object_key=EXCLUDED.object_key, size=EXCLUDED.size, source_object_key=EXCLUDED.source_object_key
	`, file.ID, key, size, file.ObjectKey)
	if err != nil {
		return apperror.WrapInternal("сохранение ссылки на обложку трека", err)
	}
	return nil
}

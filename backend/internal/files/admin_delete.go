package files

import (
	"context"
	"log"
	"time"

	"github.com/jackc/pgx/v5"

	"sharedspace/internal/apperror"
)

type AdminDeletedFile struct {
	Name       string
	OwnerID    string
	ObjectKeys []string
}

func (s *Service) lockedRemovalFile(ctx context.Context, db dbTX, fileID string) (fileRecord, error) {
	tag, err := db.Exec(ctx, `SELECT id FROM files WHERE id = $1 FOR UPDATE`, fileID)
	if err != nil {
		return fileRecord{}, apperror.WrapInternal("блокировка файла", err)
	}
	if tag.RowsAffected() == 0 {
		return fileRecord{}, apperror.NotFound("файл не найден")
	}
	file, err := s.repo.FindByIDAnyState(ctx, db, fileID)
	if err != nil {
		return fileRecord{}, apperror.WrapInternal("поиск файла", err)
	}
	return file, nil
}

func (s *Service) DeleteForModeration(ctx context.Context, tx pgx.Tx, fileID, directoryID string, updatedAt time.Time) (AdminDeletedFile, error) {
	file, err := s.lockedRemovalFile(ctx, tx, fileID)
	if err != nil {
		return AdminDeletedFile{}, err
	}
	if file.DeletedAt != nil || file.DirectoryID != directoryID || !file.UpdatedAt.Equal(updatedAt) {
		return AdminDeletedFile{}, apperror.Conflict("файл изменился, обновите список и повторите подтверждение")
	}
	rows, err := tx.Query(ctx, `SELECT $1::text AS object_key
		UNION SELECT object_key FROM file_previews WHERE file_id = $2
		UNION SELECT object_key FROM file_versions WHERE file_id = $2
		UNION SELECT pending_key FROM document_edit_sessions WHERE file_id = $2 AND pending_key IS NOT NULL`,
		file.ObjectKey, file.ID)
	if err != nil {
		return AdminDeletedFile{}, apperror.WrapInternal("поиск объектов файла", err)
	}
	keys, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return AdminDeletedFile{}, apperror.WrapInternal("чтение объектов файла", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM document_edit_sessions WHERE file_id = $1`, file.ID); err != nil {
		return AdminDeletedFile{}, apperror.WrapInternal("закрытие сессий редактирования", err)
	}
	if err := s.deleteFileRecords(ctx, tx, file); err != nil {
		return AdminDeletedFile{}, err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO file_version_cleanup (object_key, eligible_at)
		SELECT unnest($1::text[]), now()
		ON CONFLICT (object_key) DO UPDATE SET eligible_at = now()`, keys); err != nil {
		return AdminDeletedFile{}, apperror.WrapInternal("постановка объектов в очередь удаления", err)
	}
	return AdminDeletedFile{Name: file.Filename, OwnerID: file.OwnerID, ObjectKeys: keys}, nil
}

func (s *Service) CleanupModeratedObjects(ctx context.Context, keys []string) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 4*time.Second)
	defer cancel()
	for _, key := range keys {
		if err := removeUnreferencedObject(ctx, s.db, s.storage, key); err != nil {
			log.Printf("moderation object cleanup: %v", err)
			continue
		}
		if _, err := s.db.Exec(ctx, `DELETE FROM file_version_cleanup WHERE object_key = $1 AND eligible_at <= now()`, key); err != nil {
			log.Printf("moderation queue cleanup: %v", err)
		}
	}
}

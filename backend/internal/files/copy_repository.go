package files

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"sharedspace/internal/apperror"
)

type copyDirectory struct {
	id, parent, name, purpose, coverOriginal, coverPreview string
}

func personalRootForCopy(ctx context.Context, tx dbTX, userID, purpose string) (string, error) {
	var id string
	if err := tx.QueryRow(ctx, `
		SELECT id FROM directories
		WHERE owner_id = $1 AND deleted_at IS NULL AND (
			($2 = 'general' AND type = 'root') OR
			($2 = 'audio' AND is_music_root) OR
			($2 = 'image' AND is_photo_root) OR
			($2 = 'video' AND is_video_root)
		)
	`, userID, purpose).Scan(&id); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", apperror.NotFound("папка для сохранения копии не найдена")
		}
		return "", apperror.WrapInternal("поиск корня хранилища", err)
	}
	return id, nil
}

func registerCopiedPreview(ctx context.Context, tx dbTX, source, copy fileRecord, previewKey string) (string, error) {
	var originalKey string
	err := tx.QueryRow(ctx, `
		WITH original AS (
			SELECT object_key, size, mime_type FROM file_previews WHERE file_id = $4 AND source_object_key = $5
		), inserted AS (
			INSERT INTO file_previews (file_id, object_key, source_object_key, size, mime_type)
			SELECT $1, $2, $3, size, mime_type FROM original
			RETURNING file_id
		)
		SELECT original.object_key FROM original CROSS JOIN inserted
	`, copy.ID, previewKey, copy.ObjectKey, source.ID, source.ObjectKey).Scan(&originalKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", apperror.WrapInternal("сохранение превью", err)
	}
	return originalKey, nil
}

func loadCopyTree(ctx context.Context, db dbTX, id string) ([]copyDirectory, []fileRecord, error) {
	rows, err := db.Query(ctx, `
		WITH RECURSIVE tree AS (
			SELECT id, parent_id, name, purpose, 0 AS depth FROM directories WHERE id = $1 AND deleted_at IS NULL
			UNION ALL
			SELECT d.id, d.parent_id, d.name, d.purpose, tree.depth + 1
			FROM directories d JOIN tree ON tree.id = d.parent_id
			WHERE d.deleted_at IS NULL AND d.type = 'regular' AND NOT d.is_music_root
		)
		SELECT tree.id, COALESCE(tree.parent_id::text, ''), tree.name, tree.purpose,
		       COALESCE(cover.original_key, ''), COALESCE(cover.preview_key, '')
		FROM tree LEFT JOIN directory_covers cover ON cover.directory_id = tree.id
		ORDER BY tree.depth, tree.id
	`, id)
	if err != nil {
		return nil, nil, apperror.WrapInternal("чтение папок", err)
	}
	directories, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (copyDirectory, error) {
		var d copyDirectory
		err := row.Scan(&d.id, &d.parent, &d.name, &d.purpose, &d.coverOriginal, &d.coverPreview)
		return d, err
	})
	if err != nil {
		return nil, nil, apperror.WrapInternal("чтение папок", err)
	}
	if len(directories) == 0 {
		return nil, nil, apperror.NotFound("папка не найдена")
	}
	ids := make([]string, 0, len(directories))
	for _, directory := range directories {
		ids = append(ids, directory.id)
	}
	rows, err = db.Query(ctx, `
		SELECT id, directory_id, filename, extension, mime_type, size, object_key
		FROM files WHERE directory_id = ANY($1::text[]::uuid[]) AND deleted_at IS NULL ORDER BY id
	`, ids)
	if err != nil {
		return nil, nil, apperror.WrapInternal("чтение файлов папки", err)
	}
	files, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (fileRecord, error) {
		var f fileRecord
		err := row.Scan(&f.ID, &f.DirectoryID, &f.Filename, &f.Extension, &f.MimeType, &f.Size, &f.ObjectKey)
		return f, err
	})
	if err != nil {
		return nil, nil, apperror.WrapInternal("чтение файлов папки", err)
	}
	return directories, files, nil
}

func insertCopiedDirectory(ctx context.Context, tx dbTX, userID, parent string, dir copyDirectory) (CopyResponse, error) {
	base := []rune(dir.name)
	for suffix := 1; ; suffix++ {
		name := dir.name
		if suffix > 1 {
			ending := fmt.Sprintf(" (%d)", suffix)
			name = string(base[:min(len(base), 255-len(ending))]) + ending
		}
		var id string
		err := tx.QueryRow(ctx, `
			INSERT INTO directories (name, owner_id, parent_id, purpose)
			VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING id
		`, name, userID, parent, dir.purpose).Scan(&id)
		if err == nil {
			return CopyResponse{ID: id, Name: name, Kind: "directory"}, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return CopyResponse{}, apperror.WrapInternal("создание копии папки", err)
		}
	}
}

func saveCopiedDirectoryCover(ctx context.Context, tx dbTX, directoryID, original, preview string) error {
	if _, err := tx.Exec(ctx, `
		INSERT INTO directory_covers (directory_id, original_key, preview_key) VALUES ($1, $2, $3)
	`, directoryID, original, preview); err != nil {
		return apperror.WrapInternal("сохранение копии обложки", err)
	}
	return nil
}

package sharelinks

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"sharedspace/internal/apperror"
)

type Repository struct{}

func NewRepository() *Repository {
	return &Repository{}
}

func (r *Repository) Create(ctx context.Context, db dbTX, link shareLinkRecord) (shareLinkRecord, error) {
	var l shareLinkRecord
	err := db.QueryRow(ctx, `
		INSERT INTO share_links (file_id, directory_id, token, access_type, created_by, expires_at, password_hash)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, file_id, directory_id, token, access_type, created_by, expires_at, password_hash, is_active, created_at
	`, link.FileID, link.DirectoryID, link.Token, link.AccessType, link.CreatedBy, link.ExpiresAt, link.PasswordHash).Scan(
		&l.ID, &l.FileID, &l.DirectoryID, &l.Token, &l.AccessType, &l.CreatedBy, &l.ExpiresAt, &l.PasswordHash, &l.IsActive, &l.CreatedAt,
	)
	return l, err
}

func (r *Repository) FindByID(ctx context.Context, db dbTX, id string) (shareLinkRecord, error) {
	var l shareLinkRecord
	err := db.QueryRow(ctx, `
		SELECT id, file_id, directory_id, token, access_type, created_by, expires_at, password_hash, is_active, created_at
		FROM share_links WHERE id = $1
	`, id).Scan(&l.ID, &l.FileID, &l.DirectoryID, &l.Token, &l.AccessType, &l.CreatedBy, &l.ExpiresAt, &l.PasswordHash, &l.IsActive, &l.CreatedAt)
	return l, err
}

func (r *Repository) FindByToken(ctx context.Context, db dbTX, token string) (shareLinkRecord, error) {
	var l shareLinkRecord
	err := db.QueryRow(ctx, `
		SELECT id, file_id, directory_id, token, access_type, created_by, expires_at, password_hash, is_active, created_at
		FROM share_links WHERE token = $1
	`, token).Scan(&l.ID, &l.FileID, &l.DirectoryID, &l.Token, &l.AccessType, &l.CreatedBy, &l.ExpiresAt, &l.PasswordHash, &l.IsActive, &l.CreatedAt)
	return l, err
}

func (r *Repository) FindByFileID(ctx context.Context, db dbTX, fileID string, limit int) ([]shareLinkRecord, error) {
	query := `
		SELECT id, file_id, directory_id, token, access_type, created_by, expires_at, password_hash, is_active, created_at
		FROM share_links WHERE file_id = $1
		ORDER BY created_at DESC`
	args := []any{fileID}

	if limit > 0 {
		query += ` LIMIT $2`
		args = append(args, limit)
	}

	rows, err := db.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var links []shareLinkRecord
	for rows.Next() {
		var l shareLinkRecord
		if err := rows.Scan(&l.ID, &l.FileID, &l.DirectoryID, &l.Token, &l.AccessType, &l.CreatedBy, &l.ExpiresAt, &l.PasswordHash, &l.IsActive, &l.CreatedAt); err != nil {
			return nil, err
		}
		links = append(links, l)
	}
	return links, rows.Err()
}

func (r *Repository) FindByDirectoryID(ctx context.Context, db dbTX, dirID string, limit int) ([]shareLinkRecord, error) {
	query := `
		SELECT id, file_id, directory_id, token, access_type, created_by, expires_at, password_hash, is_active, created_at
		FROM share_links WHERE directory_id = $1
		ORDER BY created_at DESC`
	args := []any{dirID}

	if limit > 0 {
		query += ` LIMIT $2`
		args = append(args, limit)
	}

	rows, err := db.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var links []shareLinkRecord
	for rows.Next() {
		var l shareLinkRecord
		if err := rows.Scan(&l.ID, &l.FileID, &l.DirectoryID, &l.Token, &l.AccessType, &l.CreatedBy, &l.ExpiresAt, &l.PasswordHash, &l.IsActive, &l.CreatedAt); err != nil {
			return nil, err
		}
		links = append(links, l)
	}
	return links, rows.Err()
}

func (r *Repository) Update(ctx context.Context, db dbTX, id string, link shareLinkRecord) (shareLinkRecord, error) {
	var l shareLinkRecord
	err := db.QueryRow(ctx, `
		UPDATE share_links SET
			access_type = COALESCE(NULLIF($2, ''), access_type),
			expires_at = $3,
			password_hash = $4
		WHERE id = $1
		RETURNING id, file_id, directory_id, token, access_type, created_by, expires_at, password_hash, is_active, created_at
	`, id, link.AccessType, link.ExpiresAt, link.PasswordHash).Scan(
		&l.ID, &l.FileID, &l.DirectoryID, &l.Token, &l.AccessType, &l.CreatedBy, &l.ExpiresAt, &l.PasswordHash, &l.IsActive, &l.CreatedAt,
	)
	return l, err
}

func (r *Repository) Delete(ctx context.Context, db dbTX, id string) error {
	_, err := db.Exec(ctx, `DELETE FROM share_links WHERE id = $1`, id)
	return err
}

func (r *Repository) GetShareLinksStats(ctx context.Context, db dbTX, userID string) (count, quota int, err error) {
	err = db.QueryRow(ctx, `
		SELECT share_links_count, share_links_quota FROM effective_users WHERE id = $1 FOR UPDATE
	`, userID).Scan(&count, &quota)
	return
}

func (r *Repository) IncrementShareLinksCount(ctx context.Context, db dbTX, userID string) error {
	_, err := db.Exec(ctx, `
		UPDATE users SET share_links_count = share_links_count + 1, updated_at = now() WHERE id = $1
	`, userID)
	return err
}

func (r *Repository) DecrementShareLinksCount(ctx context.Context, db dbTX, userID string) error {
	_, err := db.Exec(ctx, `
		UPDATE users SET share_links_count = GREATEST(share_links_count - 1, 0), updated_at = now() WHERE id = $1
	`, userID)
	return err
}

func (r *Repository) GetFileByID(ctx context.Context, db dbTX, fileID string) (fileRecord, error) {
	var f fileRecord
	err := db.QueryRow(ctx, `
		SELECT id, directory_id, owner_id, object_key, filename, extension, mime_type, size, created_at,
		       COALESCE((SELECT object_key FROM file_previews p
		         WHERE p.file_id = files.id AND p.source_object_key = files.object_key), ''),
		       (SELECT purpose FROM directories d WHERE d.id = files.directory_id)
		FROM files WHERE id = $1 AND deleted_at IS NULL
	`, fileID).Scan(&f.ID, &f.DirectoryID, &f.OwnerID, &f.ObjectKey, &f.Filename, &f.Extension, &f.MimeType, &f.Size, &f.CreatedAt, &f.PreviewKey, &f.DirectoryPurpose)
	return f, err
}

func (r *Repository) GetUsernameByID(ctx context.Context, db dbTX, userID string) (string, error) {
	var username string
	err := db.QueryRow(ctx, `SELECT username FROM users WHERE id = $1`, userID).Scan(&username)
	return username, err
}

func (r *Repository) GetDirectoryByID(ctx context.Context, db dbTX, dirID string) (directoryRecord, error) {
	var d directoryRecord
	err := db.QueryRow(ctx, `
		SELECT id, name, owner_id, purpose, is_music_root,
		       COALESCE((SELECT preview_key FROM directory_covers WHERE directory_id = directories.id), '')
		FROM directories WHERE id = $1 AND deleted_at IS NULL
	`, dirID).Scan(&d.ID, &d.Name, &d.OwnerID, &d.Purpose, &d.IsMusicRoot, &d.CoverKey)
	return d, err
}

func (r *Repository) GetDirectorySubdirs(ctx context.Context, db dbTX, dirID string) ([]dirSubdirRecord, error) {
	rows, err := db.Query(ctx, `
		SELECT id, name, size_bytes, created_at, updated_at,
		       COALESCE((SELECT preview_key FROM directory_covers WHERE directory_id = directories.id), '')
		FROM directories WHERE parent_id = $1 AND deleted_at IS NULL AND type = 'regular' AND NOT is_music_root
		ORDER BY name ASC
	`, dirID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var subdirs []dirSubdirRecord
	for rows.Next() {
		var sd dirSubdirRecord
		if err := rows.Scan(&sd.ID, &sd.Name, &sd.SizeBytes, &sd.CreatedAt, &sd.UpdatedAt, &sd.CoverKey); err != nil {
			return nil, err
		}
		subdirs = append(subdirs, sd)
	}
	return subdirs, rows.Err()
}

func (r *Repository) GetDirectorySubdirsAfterCursor(ctx context.Context, db dbTX, dirID string, cursorName string, cursorID string, limit int) ([]dirSubdirRecord, bool, string, error) {
	query := `
		SELECT id, name, size_bytes, created_at, updated_at,
		       COALESCE((SELECT preview_key FROM directory_covers WHERE directory_id = directories.id), '')
		FROM directories
		WHERE parent_id = $1 AND deleted_at IS NULL AND type = 'regular' AND NOT is_music_root`
	args := []any{dirID}

	if cursorName != "" && cursorID != "" {
		query += ` AND (name, id) > ($2, $3)`
		args = append(args, cursorName, cursorID)
	}

	query += ` ORDER BY name ASC, id ASC`
	paramIdx := len(args) + 1
	query += fmt.Sprintf(` LIMIT $%d`, paramIdx)
	args = append(args, limit+1)

	rows, err := db.Query(ctx, query, args...)
	if err != nil {
		return nil, false, "", err
	}
	defer rows.Close()

	var subdirs []dirSubdirRecord
	for rows.Next() {
		var sd dirSubdirRecord
		if err := rows.Scan(&sd.ID, &sd.Name, &sd.SizeBytes, &sd.CreatedAt, &sd.UpdatedAt, &sd.CoverKey); err != nil {
			return nil, false, "", err
		}
		subdirs = append(subdirs, sd)
	}
	if err := rows.Err(); err != nil {
		return nil, false, "", err
	}

	hasMore := len(subdirs) > limit
	if hasMore {
		subdirs = subdirs[:limit]
	}

	nextCursor := ""
	if hasMore && len(subdirs) > 0 {
		last := subdirs[len(subdirs)-1]
		nextCursor = fmt.Sprintf("%s|%s", last.Name, last.ID)
	}

	return subdirs, hasMore, nextCursor, nil
}

func (r *Repository) GetDirectoryFiles(ctx context.Context, db dbTX, dirID string) ([]dirFileRecord, error) {
	rows, err := db.Query(ctx, `
		SELECT id, filename, extension, mime_type, size, object_key, created_at, updated_at,
		       COALESCE((SELECT object_key FROM file_previews WHERE file_id = files.id AND source_object_key = files.object_key), '')
		FROM files WHERE directory_id = $1 AND deleted_at IS NULL
		ORDER BY filename ASC
	`, dirID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var files []dirFileRecord
	for rows.Next() {
		var f dirFileRecord
		if err := rows.Scan(&f.ID, &f.Filename, &f.Extension, &f.MimeType, &f.Size, &f.ObjectKey, &f.CreatedAt, &f.UpdatedAt, &f.CoverKey); err != nil {
			return nil, err
		}
		files = append(files, f)
	}
	return files, rows.Err()
}

func (r *Repository) GetDirectoryFilesAfterCursor(ctx context.Context, db dbTX, dirID string, cursorFilename string, cursorID string, limit int) ([]dirFileRecord, bool, string, error) {
	query := `
		SELECT id, filename, extension, mime_type, size, object_key, created_at, updated_at,
		       COALESCE((SELECT object_key FROM file_previews WHERE file_id = files.id AND source_object_key = files.object_key), '')
		FROM files WHERE directory_id = $1 AND deleted_at IS NULL`
	args := []any{dirID}

	if cursorFilename != "" && cursorID != "" {
		query += ` AND (filename, id) > ($2, $3)`
		args = append(args, cursorFilename, cursorID)
	}

	query += ` ORDER BY filename ASC, id ASC`
	paramIdx := len(args) + 1
	query += fmt.Sprintf(` LIMIT $%d`, paramIdx)
	args = append(args, limit+1)

	rows, err := db.Query(ctx, query, args...)
	if err != nil {
		return nil, false, "", err
	}
	defer rows.Close()

	var files []dirFileRecord
	for rows.Next() {
		var f dirFileRecord
		if err := rows.Scan(&f.ID, &f.Filename, &f.Extension, &f.MimeType, &f.Size, &f.ObjectKey, &f.CreatedAt, &f.UpdatedAt, &f.CoverKey); err != nil {
			return nil, false, "", err
		}
		files = append(files, f)
	}
	if err := rows.Err(); err != nil {
		return nil, false, "", err
	}

	hasMore := len(files) > limit
	if hasMore {
		files = files[:limit]
	}

	nextCursor := ""
	if hasMore && len(files) > 0 {
		last := files[len(files)-1]
		nextCursor = fmt.Sprintf("%s|%s", last.Filename, last.ID)
	}

	return files, hasMore, nextCursor, nil
}

func (r *Repository) DeleteByFileIDs(ctx context.Context, db dbTX, fileIDs []string) (map[string]int, error) {
	if len(fileIDs) == 0 {
		return nil, nil
	}

	rows, err := db.Query(ctx, `DELETE FROM share_links WHERE file_id = ANY($1) RETURNING created_by`, fileIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	counts := make(map[string]int)
	for rows.Next() {
		var createdBy string
		if err := rows.Scan(&createdBy); err != nil {
			return nil, err
		}
		counts[createdBy]++
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return counts, nil
}

func (r *Repository) DeleteByDirectoryIDs(ctx context.Context, db dbTX, dirIDs []string) (map[string]int, error) {
	if len(dirIDs) == 0 {
		return nil, nil
	}

	rows, err := db.Query(ctx, `DELETE FROM share_links WHERE directory_id = ANY($1) RETURNING created_by`, dirIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	counts := make(map[string]int)
	for rows.Next() {
		var createdBy string
		if err := rows.Scan(&createdBy); err != nil {
			return nil, err
		}
		counts[createdBy]++
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return counts, nil
}

func (r *Repository) DeleteByUserID(ctx context.Context, db dbTX, userID string) (int, error) {
	tag, err := db.Exec(ctx, `DELETE FROM share_links WHERE created_by = $1`, userID)
	if err != nil {
		return 0, err
	}
	return int(tag.RowsAffected()), nil
}

func (r *Repository) DecrementShareLinksCounts(ctx context.Context, db dbTX, counts map[string]int) error {
	for userID, n := range counts {
		if n <= 0 {
			continue
		}
		if _, err := db.Exec(ctx, `
			UPDATE users SET share_links_count = GREATEST(share_links_count - $1, 0), updated_at = now() WHERE id = $2
		`, n, userID); err != nil {
			return err
		}
	}
	return nil
}

func (r *Repository) SetActiveByFileIDs(ctx context.Context, db dbTX, fileIDs []string, active bool) error {
	if len(fileIDs) == 0 {
		return nil
	}
	_, err := db.Exec(ctx, `UPDATE share_links SET is_active = $1 WHERE file_id = ANY($2)`, active, fileIDs)
	return err
}

func (r *Repository) SetActiveByDirectoryIDs(ctx context.Context, db dbTX, dirIDs []string, active bool) error {
	if len(dirIDs) == 0 {
		return nil
	}
	_, err := db.Exec(ctx, `UPDATE share_links SET is_active = $1 WHERE directory_id = ANY($2)`, active, dirIDs)
	return err
}

func (r *Repository) ListPublicShareLinks(ctx context.Context, db dbTX) ([]sitemapEntry, error) {
	rows, err := db.Query(ctx, `
		SELECT token,
		       CASE WHEN directory_id IS NOT NULL THEN true ELSE false END AS is_directory,
		       created_at
		FROM share_links
		WHERE access_type = 'public'
		  AND is_active = true
		  AND (expires_at IS NULL OR expires_at > NOW())
		ORDER BY created_at DESC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var entries []sitemapEntry
	for rows.Next() {
		var e sitemapEntry
		if err := rows.Scan(&e.Token, &e.IsDirectory, &e.CreatedAt); err != nil {
			return nil, err
		}
		entries = append(entries, e)
	}
	return entries, rows.Err()
}

func (r *Repository) IsSubdirectory(ctx context.Context, db dbTX, parentID, childID string) (bool, error) {
	var count int
	err := db.QueryRow(ctx, `
		WITH RECURSIVE dir_tree AS (
			SELECT id, parent_id FROM directories WHERE id = $2 AND deleted_at IS NULL AND NOT is_music_root
			UNION ALL
			SELECT d.id, d.parent_id FROM directories d
			INNER JOIN dir_tree dt ON d.id = dt.parent_id
			WHERE d.deleted_at IS NULL AND NOT d.is_music_root
		)
		SELECT COUNT(*) FROM dir_tree WHERE id = $1
	`, parentID, childID).Scan(&count)
	if err != nil {
		return false, err
	}
	return count > 0, nil
}

func (r *Repository) CopySource(ctx context.Context, db dbTX, token, password string) (fileID, directoryID string, err error) {
	link, err := r.FindByToken(ctx, db, token)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !link.IsActive) {
		return "", "", apperror.NotFound("ссылка недоступна")
	}
	if err != nil {
		return "", "", apperror.WrapInternal("поиск ссылки", err)
	}
	if err := checkLinkAccess(link, password, true); err != nil {
		return "", "", err
	}
	if link.FileID != nil {
		fileID = *link.FileID
	}
	if link.DirectoryID != nil {
		directoryID = *link.DirectoryID
	}
	return fileID, directoryID, nil
}

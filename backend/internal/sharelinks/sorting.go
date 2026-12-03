package sharelinks

import (
	"context"
	"crypto/sha256"
	"fmt"
	"sharedspace/internal/apperror"
	"sharedspace/internal/listquery"
	"strconv"
	"time"
)

func publicSort(dirID, token, kind string, p ResolveDirectoryParams) (string, []any, string, string, int, error) {
	column := map[string]string{"name": "lower(filename)", "size": "size", "created_at": "created_at", "updated_at": "updated_at"}[p.SortBy]
	if kind == "directories" {
		column = map[string]string{"name": "lower(name)", "size": "size_bytes", "created_at": "created_at", "updated_at": "updated_at"}[p.SortBy]
	}
	order := p.Order
	if order == "" {
		order = "asc"
	}
	limit, raw := p.FilesLimit, p.FilesCursor
	if kind == "directories" {
		limit, raw = p.DirsLimit, p.DirsCursor
	}
	if limit == 0 {
		limit = 20
	}
	if column == "" || (order != "asc" && order != "desc") || limit < 1 || limit > 100 {
		return "", nil, "", "", 0, apperror.Validation("некорректная сортировка или лимит")
	}
	scope := fmt.Sprintf("public:%x:%s:%s:%s:%s", sha256.Sum256([]byte(token)), dirID, kind, p.SortBy, order)
	args := []any{dirID}
	tail := ""
	if raw != "" {
		c, err := listquery.Decode(raw, scope)
		if err != nil {
			return "", nil, "", "", 0, apperror.Validation("курсор не соответствует сортировке")
		}
		var key any = c.Value
		if p.SortBy == "size" {
			value, err := strconv.ParseInt(c.Value, 10, 64)
			if err != nil || value < 0 {
				return "", nil, "", "", 0, apperror.Validation("некорректный курсор")
			}
			key = value
		} else if p.SortBy == "created_at" || p.SortBy == "updated_at" {
			value, err := time.Parse(time.RFC3339Nano, c.Value)
			if err != nil {
				return "", nil, "", "", 0, apperror.Validation("некорректный курсор")
			}
			key = value
		}
		op := ">"
		if order == "desc" {
			op = "<"
		}
		tail = fmt.Sprintf(" AND (%s,id)%s($2,$3::uuid)", column, op)
		args = append(args, key, c.ID)
	}
	tail += " ORDER BY " + column + " " + order + ",id " + order + fmt.Sprintf(" LIMIT $%d", len(args)+1)
	args = append(args, limit+1)
	return tail, args, column, scope, limit, nil
}
func publicSortKey(value any) string {
	if t, ok := value.(time.Time); ok {
		return t.UTC().Format(time.RFC3339Nano)
	}
	return fmt.Sprint(value)
}
func (r *Repository) GetSortedDirectorySubdirs(ctx context.Context, db dbTX, dirID, token string, p ResolveDirectoryParams) ([]dirSubdirRecord, string, error) {
	tail, args, column, scope, limit, err := publicSort(dirID, token, "directories", p)
	if err != nil {
		return nil, "", err
	}
	rows, err := db.Query(ctx, `SELECT id,name,size_bytes,created_at,updated_at,COALESCE((SELECT preview_key FROM directory_covers WHERE directory_id=directories.id),''),`+column+` FROM directories WHERE parent_id=$1 AND deleted_at IS NULL AND type='regular' AND NOT is_music_root`+tail, args...)
	if err != nil {
		return nil, "", err
	}
	defer rows.Close()
	items := make([]dirSubdirRecord, 0, limit+1)
	for rows.Next() {
		var item dirSubdirRecord
		var key any
		if err := rows.Scan(&item.ID, &item.Name, &item.SizeBytes, &item.CreatedAt, &item.UpdatedAt, &item.CoverKey, &key); err != nil {
			return nil, "", err
		}
		item.SortKey = publicSortKey(key)
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, "", err
	}
	next := ""
	if len(items) > limit {
		items = items[:limit]
		last := items[limit-1]
		next = listquery.Encode(scope, last.SortKey, last.ID)
	}
	return items, next, nil
}
func (r *Repository) GetSortedDirectoryFiles(ctx context.Context, db dbTX, dirID, token string, p ResolveDirectoryParams) ([]dirFileRecord, string, error) {
	tail, args, column, scope, limit, err := publicSort(dirID, token, "files", p)
	if err != nil {
		return nil, "", err
	}
	rows, err := db.Query(ctx, `SELECT id,filename,extension,mime_type,size,object_key,created_at,updated_at,COALESCE((SELECT object_key FROM file_previews WHERE file_id=files.id AND source_object_key=files.object_key),''),`+column+` FROM files WHERE directory_id=$1 AND deleted_at IS NULL`+tail, args...)
	if err != nil {
		return nil, "", err
	}
	defer rows.Close()
	items := make([]dirFileRecord, 0, limit+1)
	for rows.Next() {
		var item dirFileRecord
		var key any
		if err := rows.Scan(&item.ID, &item.Filename, &item.Extension, &item.MimeType, &item.Size, &item.ObjectKey, &item.CreatedAt, &item.UpdatedAt, &item.CoverKey, &key); err != nil {
			return nil, "", err
		}
		item.SortKey = publicSortKey(key)
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, "", err
	}
	next := ""
	if len(items) > limit {
		items = items[:limit]
		last := items[limit-1]
		next = listquery.Encode(scope, last.SortKey, last.ID)
	}
	return items, next, nil
}
func (s *Service) resolveSortedDirectory(ctx context.Context, link shareLinkRecord, dir directoryRecord, username string, p ResolveDirectoryParams) (DirectoryContentResponse, error) {
	if _, _, _, _, _, err := publicSort(dir.ID, link.Token, "directories", p); err != nil {
		return DirectoryContentResponse{}, err
	}
	if _, _, _, _, _, err := publicSort(dir.ID, link.Token, "files", p); err != nil {
		return DirectoryContentResponse{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	dirs, dc, err := s.repo.GetSortedDirectorySubdirs(ctx, s.db, dir.ID, link.Token, p)
	if err != nil {
		return DirectoryContentResponse{}, err
	}
	files, fc, err := s.repo.GetSortedDirectoryFiles(ctx, s.db, dir.ID, link.Token, p)
	if err != nil {
		return DirectoryContentResponse{}, err
	}
	result := DirectoryContentResponse{ID: dir.ID, Name: dir.Name, Token: link.Token, Purpose: dir.Purpose, OwnerUsername: username, CoverURL: s.coverURL(ctx, dir.CoverKey), NextDirsCursor: dc, NextFilesCursor: fc, Subdirectories: []DirectorySubdir{}, Files: []DirectoryFileItem{}}
	for _, d := range dirs {
		result.Subdirectories = append(result.Subdirectories, DirectorySubdir{ID: d.ID, Name: d.Name, SizeBytes: d.SizeBytes, CreatedAt: d.CreatedAt, UpdatedAt: d.UpdatedAt, CoverURL: s.coverURL(ctx, d.CoverKey)})
	}
	for _, f := range files {
		url, err := s.storage.PresignedGetURL(ctx, f.ObjectKey, 24*time.Hour)
		if err != nil {
			return DirectoryContentResponse{}, apperror.WrapInternal("получение ссылки на файл", err)
		}
		result.Files = append(result.Files, DirectoryFileItem{ID: f.ID, Filename: f.Filename, Extension: f.Extension, MimeType: f.MimeType, Size: f.Size, URL: url, CreatedAt: f.CreatedAt, UpdatedAt: f.UpdatedAt, CoverURL: s.coverURL(ctx, f.CoverKey)})
	}
	return result, nil
}

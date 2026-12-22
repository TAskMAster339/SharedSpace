package dirs

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"sharedspace/internal/apperror"
	"sharedspace/internal/listquery"
)

func validateSort(p ContentsPaginationParams) error {
	if p.SortBy != "name" && p.SortBy != "created_at" && p.SortBy != "updated_at" && p.SortBy != "size" {
		return apperror.Validation("неверное поле сортировки")
	}
	if p.Order != "" && p.Order != "asc" && p.Order != "desc" {
		return apperror.Validation("неверное направление сортировки")
	}
	if p.FilesLimit < 0 || p.DirsLimit < 0 || p.FilesLimit > 100 || p.DirsLimit > 100 {
		return apperror.Validation("лимит должен быть от 1 до 100")
	}
	return nil
}

func sortedSQL(parentID, kind string, p ContentsPaginationParams, cursor string) (string, []any, string, error) {
	if err := validateSort(p); err != nil {
		return "", nil, "", err
	}
	order := p.Order
	if order == "" {
		order = "asc"
	}
	column := map[string]string{"name": "lower(name)", "created_at": "created_at", "updated_at": "updated_at", "size": "size_bytes"}[p.SortBy]
	if kind == "files" {
		if p.SortBy == "name" {
			column = "lower(filename)"
		}
		if p.SortBy == "size" {
			column = "size"
		}
	}
	scope := "directory:" + parentID + ":" + kind + ":" + p.SortBy + ":" + order
	args := []any{parentID}
	condition := ""
	if cursor != "" {
		c, err := listquery.Decode(cursor, scope)
		if err != nil {
			return "", nil, "", apperror.Validation("курсор не соответствует сортировке")
		}
		var value any = c.Value
		if p.SortBy == "size" {
			n, e := strconv.ParseInt(c.Value, 10, 64)
			if e != nil || n < 0 {
				return "", nil, "", apperror.Validation("некорректный курсор")
			}
			value = n
		}
		if p.SortBy == "created_at" || p.SortBy == "updated_at" {
			t, e := time.Parse(time.RFC3339Nano, c.Value)
			if e != nil {
				return "", nil, "", apperror.Validation("некорректный курсор")
			}
			value = t
		}
		op := ">"
		if order == "desc" {
			op = "<"
		}
		condition = fmt.Sprintf(" AND (%s,id)%s($2,$3::uuid)", column, op)
		args = append(args, value, c.ID)
	}
	return condition + " ORDER BY " + column + " " + order + ",id " + order, args, scope, nil
}
func sortKey(v any) string {
	if t, ok := v.(time.Time); ok {
		return t.UTC().Format(time.RFC3339Nano)
	}
	return fmt.Sprint(v)
}

func (r *Repository) FindSortedDirectories(ctx context.Context, db dbTX, parent string, p ContentsPaginationParams) ([]directoryRecord, bool, string, error) {
	tail, args, scope, err := sortedSQL(parent, "directories", p, p.DirsCursor)
	if err != nil {
		return nil, false, "", err
	}
	column := map[string]string{"name": "lower(name)", "size": "size_bytes", "created_at": "created_at", "updated_at": "updated_at"}[p.SortBy]
	limit := p.DirsLimit
	if limit == 0 {
		limit = 20
	}
	sql := `SELECT id,name,owner_id,parent_id,type,purpose,(is_music_root OR is_shared_music_root),(is_photo_root OR is_shared_photo_root), (is_video_root OR is_shared_video_root),files_count,size_bytes,created_at,updated_at,` + column + ` FROM directories WHERE parent_id=$1 AND deleted_at IS NULL` + tail + fmt.Sprintf(" LIMIT $%d", len(args)+1)
	rows, err := db.Query(ctx, sql, append(args, limit+1)...)
	if err != nil {
		return nil, false, "", err
	}
	defer rows.Close()
	records := make([]directoryRecord, 0, limit+1)
	keys := make([]string, 0, limit+1)
	for rows.Next() {
		var d directoryRecord
		var key any
		if err := rows.Scan(&d.ID, &d.Name, &d.OwnerID, &d.ParentID, &d.Type, &d.Purpose, &d.IsMusicRoot, &d.IsPhotoRoot, &d.IsVideoRoot, &d.FilesCount, &d.SizeBytes, &d.CreatedAt, &d.UpdatedAt, &key); err != nil {
			return nil, false, "", err
		}
		records = append(records, d)
		keys = append(keys, sortKey(key))
	}
	if err := rows.Err(); err != nil {
		return nil, false, "", err
	}
	more := len(records) > limit
	next := ""
	if more {
		records = records[:limit]
		next = listquery.Encode(scope, keys[limit-1], records[limit-1].ID)
	}
	return records, more, next, nil
}
func (r *Repository) FindSortedFiles(ctx context.Context, db dbTX, parent string, p ContentsPaginationParams) ([]fileRecord, bool, string, error) {
	tail, args, scope, err := sortedSQL(parent, "files", p, p.FilesCursor)
	if err != nil {
		return nil, false, "", err
	}
	column := map[string]string{"name": "lower(filename)", "size": "size", "created_at": "created_at", "updated_at": "updated_at"}[p.SortBy]
	limit := p.FilesLimit
	if limit == 0 {
		limit = 20
	}
	sql := `SELECT id,owner_id,filename,extension,mime_type,size,created_at,updated_at,
 COALESCE((SELECT object_key FROM file_previews WHERE file_id=files.id AND source_object_key=files.object_key),''),` + column + ` FROM files WHERE directory_id=$1 AND deleted_at IS NULL` + tail + fmt.Sprintf(" LIMIT $%d", len(args)+1)
	rows, err := db.Query(ctx, sql, append(args, limit+1)...)
	if err != nil {
		return nil, false, "", err
	}
	defer rows.Close()
	records := make([]fileRecord, 0, limit+1)
	keys := make([]string, 0, limit+1)
	for rows.Next() {
		var f fileRecord
		var key any
		if err := rows.Scan(&f.ID, &f.OwnerID, &f.Filename, &f.Extension, &f.MimeType, &f.Size, &f.CreatedAt, &f.UpdatedAt, &f.CoverKey, &key); err != nil {
			return nil, false, "", err
		}
		records = append(records, f)
		keys = append(keys, sortKey(key))
	}
	if err := rows.Err(); err != nil {
		return nil, false, "", err
	}
	more := len(records) > limit
	next := ""
	if more {
		records = records[:limit]
		next = listquery.Encode(scope, keys[limit-1], records[limit-1].ID)
	}
	return records, more, next, nil
}
func (s *Service) loadSortedContents(ctx context.Context, user string, dir directoryRecord, p ContentsPaginationParams) (*DirectoryContentsResponse, error) {
	if err := validateSort(p); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	dirs, dm, dc, err := s.repo.FindSortedDirectories(ctx, s.db, dir.ID, p)
	if err != nil {
		return nil, err
	}
	files, fm, fc, err := s.repo.FindSortedFiles(ctx, s.db, dir.ID, p)
	if err != nil {
		return nil, err
	}
	return s.composeContents(ctx, user, dir, dirs, files, dm, dc, fm, fc), nil
}

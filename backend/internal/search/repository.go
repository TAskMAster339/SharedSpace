package search

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"sharedspace/internal/listquery"
)

type DB interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}
type Repository struct{ db DB }

func NewRepository(db DB) *Repository { return &Repository{db: db} }

func candidateScope(kind string) string {
	candidates := `SELECT * FROM files WHERE deleted_at IS NULL AND filename ILIKE $2 ESCAPE E'\\'`
	origins := `SELECT DISTINCT directory_id AS id FROM candidates`
	if kind == "directories" {
		candidates = `SELECT * FROM directories WHERE deleted_at IS NULL AND type<>'root' AND name ILIKE $2 ESCAPE E'\\'`
		origins = `SELECT id FROM candidates UNION SELECT parent_id FROM candidates WHERE parent_id IS NOT NULL`
	}
	return `WITH RECURSIVE candidates AS MATERIALIZED (` + candidates + `), origins AS (` + origins + `),
 ancestry AS (
  SELECT o.id AS origin,d.id,d.parent_id,d.owner_id,d.deleted_at,0 AS depth,ARRAY[d.id] AS visited
  FROM origins o JOIN directories d ON d.id=o.id
  UNION ALL
  SELECT a.origin,d.id,d.parent_id,d.owner_id,d.deleted_at,a.depth+1,a.visited||d.id
  FROM ancestry a JOIN directories d ON d.id=a.parent_id WHERE NOT d.id=ANY(a.visited)
 ), nearest AS (
  SELECT DISTINCT ON(a.origin) a.origin,a.owner_id,sd.id AS shared_id,sd.owner_id AS shared_owner
  FROM ancestry a LEFT JOIN shared_directories sd ON sd.directory_id=a.id
  WHERE sd.id IS NOT NULL OR a.parent_id IS NULL
  ORDER BY a.origin,(sd.id IS NOT NULL) DESC,a.depth
 ), visible AS (
  SELECT n.origin AS id FROM nearest n
  WHERE NOT EXISTS(SELECT 1 FROM ancestry a WHERE a.origin=n.origin AND a.deleted_at IS NOT NULL)
  AND ((n.shared_id IS NULL AND n.owner_id=$1) OR n.shared_owner=$1 OR EXISTS(
   SELECT 1 FROM shared_directory_members m WHERE m.shared_directory_id=n.shared_id AND m.user_id=$1))
 ) `
}

func (r *Repository) Find(ctx context.Context, userID, kind, pattern string, cursor *listquery.Cursor, limit int) ([]Item, error) {
	var sql, key string
	args := []any{userID, pattern}
	switch kind {
	case "files":
		key = "lower(f.filename)"
		sql = candidateScope(kind) + `SELECT f.id,f.filename,f.directory_id::text,d.name,f.size,f.mime_type,f.extension,
  ''::text,''::text,''::text,f.created_at,f.updated_at,lower(f.filename),false,false
  FROM candidates f JOIN visible v ON v.id=f.directory_id JOIN directories d ON d.id=f.directory_id
  WHERE f.deleted_at IS NULL AND f.filename ILIKE $2 ESCAPE E'\\'`
	case "directories":
		key = "lower(d.name)"
		sql = candidateScope(kind) + `SELECT d.id,d.name,
  CASE WHEN p.id IS NOT NULL THEN p.id::text ELSE '' END,COALESCE(p.name,''),d.size_bytes,
  ''::text,''::text,''::text,''::text,''::text,d.created_at,d.updated_at,lower(d.name),(d.is_music_root OR d.is_video_root OR d.is_photo_root OR d.is_shared_music_root OR d.is_shared_photo_root OR d.is_shared_video_root),EXISTS(SELECT 1 FROM shared_directories sd WHERE sd.directory_id=d.id)
  FROM candidates d JOIN visible v ON v.id=d.id
  LEFT JOIN directories p ON p.id=d.parent_id AND p.id IN (SELECT id FROM visible)
  WHERE d.type<>'root' AND d.name ILIKE $2 ESCAPE E'\\'`
	case "users":
		literal := strings.TrimSuffix(strings.TrimPrefix(pattern, "%"), "%")
		args = append(args, literal, literal+"%")
		key = `(CASE WHEN u.username ILIKE $3 ESCAPE E'\\' THEN '0:'
   WHEN u.username ILIKE $4 ESCAPE E'\\' THEN '1:'
   WHEN (u.first_name ILIKE $4 ESCAPE E'\\' OR u.second_name ILIKE $4 ESCAPE E'\\' OR (COALESCE(u.first_name,'') || ' ' || COALESCE(u.second_name,'')) ILIKE $4 ESCAPE E'\\') THEN '2:'
   WHEN u.username ILIKE $2 ESCAPE E'\\' THEN '3:'
   WHEN (COALESCE(u.first_name,'') || ' ' || COALESCE(u.second_name,'')) ILIKE $2 ESCAPE E'\\' THEN '4:'
   ELSE '5:' END || lower(u.username))`
		sql = `SELECT u.id,u.username,''::text,''::text,0::bigint,''::text,''::text,u.username,
  COALESCE(u.first_name,''),COALESCE(u.second_name,''),u.created_at,u.updated_at,` + key + `,false,false
  FROM users u WHERE u.id<>$1 AND (u.username ILIKE $2 ESCAPE E'\\' OR u.email ILIKE $2 ESCAPE E'\\'
  OR (COALESCE(u.first_name,'') || ' ' || COALESCE(u.second_name,'')) ILIKE $2 ESCAPE E'\\')`
	default:
		return nil, fmt.Errorf("invalid search category")
	}
	if cursor != nil {
		sql += fmt.Sprintf(" AND (%s,%s.id)>($%d,$%d::uuid)", key, map[string]string{"files": "f", "directories": "d", "users": "u"}[kind], len(args)+1, len(args)+2)
		args = append(args, cursor.Value, cursor.ID)
	}
	sql += fmt.Sprintf(" ORDER BY %s ASC,%s.id ASC LIMIT $%d", key, map[string]string{"files": "f", "directories": "d", "users": "u"}[kind], len(args)+1)
	args = append(args, limit+1)
	rows, err := r.db.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]Item, 0, limit+1)
	for rows.Next() {
		var item Item
		if err := rows.Scan(&item.ID, &item.Name, &item.ParentID, &item.ParentName, &item.Size, &item.MimeType, &item.Extension,
			&item.Username, &item.FirstName, &item.SecondName, &item.CreatedAt, &item.UpdatedAt, &item.Key, &item.IsSystem, &item.IsShared); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

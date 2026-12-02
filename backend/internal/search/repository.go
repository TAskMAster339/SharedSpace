package search

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"sharedspace/internal/listquery"
)

type DB interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}
type Repository struct{ db DB }

func NewRepository(db DB) *Repository { return &Repository{db: db} }

// Seeds are personal roots and shared directories with view access. A nested
// share replaces inherited access, just as access.Checker does. Ancestor checks
// exclude active-looking legacy descendants underneath a trashed directory.
const visibleDirectories = `WITH RECURSIVE seeds AS (
 SELECT d.id,d.parent_id,d.deleted_at FROM directories d WHERE d.deleted_at IS NULL AND (
 (d.type='root' AND d.owner_id=$1) OR EXISTS(
 SELECT 1 FROM shared_directories sd WHERE sd.directory_id=d.id AND
 (sd.owner_id=$1 OR EXISTS(SELECT 1 FROM shared_directory_members m WHERE m.shared_directory_id=sd.id AND m.user_id=$1))))
), ancestors AS (
 SELECT id AS seed_id,id,parent_id,deleted_at FROM seeds
 UNION
 SELECT a.seed_id,d.id,d.parent_id,d.deleted_at FROM ancestors a JOIN directories d ON d.id=a.parent_id
), visible AS (
 SELECT s.id FROM seeds s WHERE NOT EXISTS(SELECT 1 FROM ancestors a WHERE a.seed_id=s.id AND a.deleted_at IS NOT NULL)
 UNION
 SELECT d.id FROM directories d JOIN visible v ON d.parent_id=v.id WHERE d.deleted_at IS NULL AND (
 NOT EXISTS(SELECT 1 FROM shared_directories sd WHERE sd.directory_id=d.id) OR EXISTS(
 SELECT 1 FROM shared_directories sd WHERE sd.directory_id=d.id AND
 (sd.owner_id=$1 OR EXISTS(SELECT 1 FROM shared_directory_members m WHERE m.shared_directory_id=sd.id AND m.user_id=$1))))
) `

func (r *Repository) Find(ctx context.Context, userID, kind, pattern string, cursor *listquery.Cursor, limit int) ([]Item, error) {
	// All fragments below are fixed by the internal category, never user SQL.
	var sql, key string
	switch kind {
	case "files":
		key = "lower(f.filename)"
		sql = visibleDirectories + `SELECT f.id,f.filename,f.directory_id::text,d.name,f.size,f.mime_type,f.extension,
  ''::text,''::text,''::text,f.created_at,f.updated_at,lower(f.filename)
  FROM files f JOIN visible v ON v.id=f.directory_id JOIN directories d ON d.id=f.directory_id
  WHERE f.deleted_at IS NULL AND f.filename ILIKE $2 ESCAPE E'\\'`
	case "directories":
		key = "lower(d.name)"
		sql = visibleDirectories + `SELECT d.id,d.name,
  CASE WHEN p.id IS NOT NULL THEN p.id::text ELSE '' END,COALESCE(p.name,''),d.size_bytes,
  ''::text,''::text,''::text,''::text,''::text,d.created_at,d.updated_at,lower(d.name)
  FROM directories d JOIN visible v ON v.id=d.id
  LEFT JOIN directories p ON p.id=d.parent_id AND p.id IN (SELECT id FROM visible)
  WHERE d.type<>'root' AND d.name ILIKE $2 ESCAPE E'\\'`
	case "users":
		key = "lower(u.username)"
		sql = `SELECT u.id,u.username,''::text,''::text,0::bigint,''::text,''::text,u.username,
  COALESCE(u.first_name,''),COALESCE(u.second_name,''),u.created_at,u.updated_at,lower(u.username)
  FROM users u WHERE u.id<>$1 AND (u.username ILIKE $2 ESCAPE E'\\' OR u.email ILIKE $2 ESCAPE E'\\'
  OR (COALESCE(u.first_name,'') || ' ' || COALESCE(u.second_name,'')) ILIKE $2 ESCAPE E'\\')`
	default:
		return nil, fmt.Errorf("invalid search category")
	}
	args := []any{userID, pattern}
	if cursor != nil {
		sql += fmt.Sprintf(" AND (%s,%s.id)>($3,$4::uuid)", key, map[string]string{"files": "f", "directories": "d", "users": "u"}[kind])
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
			&item.Username, &item.FirstName, &item.SecondName, &item.CreatedAt, &item.UpdatedAt, &item.Key); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

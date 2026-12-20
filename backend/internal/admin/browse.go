package admin

import (
	"context"
	"net/url"
	"strings"

	"github.com/jackc/pgx/v5"

	"sharedspace/internal/apperror"
)

const ancestors = `WITH RECURSIVE parents AS (
 SELECT id,parent_id,name,owner_id,type,ARRAY[id] seen FROM directories WHERE id=$1 AND deleted_at IS NULL
 UNION ALL SELECT d.id,d.parent_id,d.name,d.owner_id,d.type,p.seen||d.id FROM parents p
 JOIN directories d ON d.id=p.parent_id WHERE d.deleted_at IS NULL AND NOT d.id=ANY(p.seen)
)`
const accessibleShares = `SELECT directory_id FROM shared_directories sd WHERE sd.owner_id=$2 OR EXISTS
 (SELECT 1 FROM shared_directory_members m WHERE m.shared_directory_id=sd.id AND m.user_id=$2)`

func browsePath(ctx context.Context, db querier, owner, directory, mode, file string) ([]Breadcrumb, error) {
	if mode == "" {
		return directoryPath(ctx, db, owner, directory)
	}
	if mode != "owned" && mode != "shared" {
		return nil, apperror.Validation("Неизвестный режим просмотра")
	}
	if directory == "" && file == "" {
		return []Breadcrumb{}, nil
	}
	if mode == "owned" && file == "" {
		return nil, apperror.Validation("Выберите файл")
	}
	rows, err := db.Query(ctx, ancestors+`
 SELECT id,name FROM parents WHERE EXISTS (SELECT 1 FROM parents WHERE parent_id IS NULL AND type='root')
 AND (CASE WHEN $3='owned' THEN EXISTS (SELECT 1 FROM files WHERE id=NULLIF($4,'')::uuid AND owner_id=$2 AND directory_id=$1 AND deleted_at IS NULL)
 ELSE cardinality(seen)<=(SELECT max(cardinality(seen)) FROM parents WHERE id IN (`+accessibleShares+`)) END)
 ORDER BY cardinality(seen) DESC`, directory, owner, mode, file)
	if err != nil {
		return nil, err
	}
	path, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Breadcrumb])
	if err != nil {
		return nil, err
	}
	if len(path) == 0 {
		return nil, apperror.NotFound("Папка не найдена")
	}
	return path, nil
}

var ancestorsForEntry = strings.Replace(ancestors, "id=$1", "id=e.directory_id", 1)

func listEntries(ctx context.Context, tx pgx.Tx, owner string, path []Breadcrumb, q url.Values, offset int) (Contents, error) {
	var dir any
	if len(path) > 0 {
		dir = path[len(path)-1].ID
	}
	source := `SELECT id,name,'directory' AS kind,owner_id,updated_at,size_bytes AS size,'' AS mime_type,parent_id AS directory_id FROM directories WHERE parent_id=$1 AND deleted_at IS NULL
 UNION ALL SELECT id,filename,'file',owner_id,updated_at,size,mime_type,directory_id FROM files WHERE directory_id=$1 AND deleted_at IS NULL`
	if q.Get("mode") == "owned" {
		source = `SELECT id,filename AS name,'file' AS kind,owner_id,updated_at,size,mime_type,directory_id FROM files WHERE owner_id=$2 AND deleted_at IS NULL`
	} else if dir == nil {
		source = `SELECT id,name,'directory' AS kind,owner_id,updated_at,size_bytes AS size,'' AS mime_type,id AS directory_id FROM directories WHERE id IN (` + accessibleShares + `) AND deleted_at IS NULL`
	}
	order := map[string]string{"size": "e.size DESC", "date": "e.updated_at DESC", "name": "e.name", "": "e.name"}[q.Get("sort")]
	if order == "" {
		return Contents{}, apperror.Validation("Неизвестная сортировка")
	}
	rows, err := tx.Query(ctx, `SELECT e.id,e.name,e.kind,e.owner_id,u.username,e.updated_at,e.size,e.mime_type,e.directory_id,p.location
 FROM (`+source+`) e JOIN users u ON u.id=e.owner_id
 JOIN LATERAL (`+ancestorsForEntry+` SELECT string_agg(name,' / ' ORDER BY cardinality(seen) DESC) AS location FROM parents HAVING bool_or(parent_id IS NULL AND type='root')) p ON true
 WHERE ($1::uuid IS NULL OR e.directory_id=$1) AND $2::uuid IS NOT NULL AND strpos(lower(e.name),lower($3))>0
 ORDER BY e.kind,`+order+`,e.id LIMIT $4 OFFSET $5`, dir, owner, q.Get("q"), pageSize+1, offset)
	if err != nil {
		return Contents{}, apperror.WrapInternal("чтение папки", err)
	}
	page, err := collectPage(rows, pgx.RowToStructByPos[Entry])
	return Contents{Page: page, Path: path}, err
}

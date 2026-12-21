package admin

import (
	"context"
	"errors"
	"net/url"

	"github.com/jackc/pgx/v5"

	"sharedspace/internal/access"
	"sharedspace/internal/apperror"
)

const accountColumns = `id, username, first_name, second_name, email, role, activated, storage_quota,
	share_links_quota, shared_dirs_quota, created_at, updated_at, storage_used, share_links_count, shared_dirs_count,
 (SELECT role FROM effective_users e WHERE e.id=users.id),
 (SELECT storage_quota FROM effective_users e WHERE e.id=users.id)`

func readAccount(row pgx.Row) (Account, error) {
	var a Account
	err := row.Scan(&a.ID, &a.Username, &a.FirstName, &a.SecondName, &a.Email, &a.Role, &a.Activated,
		&a.StorageQuota, &a.ShareLinksQuota, &a.SharedDirsQuota, &a.CreatedAt, &a.UpdatedAt, &a.StorageUsed,
		&a.ShareLinksCount, &a.SharedDirsCount, &a.EffectiveRole, &a.EffectiveQuota)
	return a, err
}

func accountError(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return apperror.NotFound("пользователь не найден")
	}
	return apperror.WrapInternal("получение или изменение пользователя", err)
}

const pageSize = 30

func collectPage[T any](rows pgx.Rows, scan pgx.RowToFunc[T]) (Page[T], error) {
	items, err := pgx.CollectRows(rows, scan)
	if err != nil {
		return Page[T]{}, err
	}
	if len(items) > pageSize {
		return Page[T]{Items: items[:pageSize], HasMore: true}, nil
	}
	return Page[T]{Items: items}, nil
}

func (s *Service) accounts(ctx context.Context, search string, offset int, q url.Values) (Page[Account], error) {
	rows, err := s.db.Query(ctx, `SELECT `+accountColumns+` FROM users
		WHERE ($1 = '' OR strpos(lower(username), lower($1)) > 0 OR strpos(lower(email), lower($1)) > 0 OR id::text = $1)
 AND ($4='' OR (SELECT role::text FROM effective_users e WHERE e.id=users.id)=$4) AND ($5='' OR activated::text=$5)
 ORDER BY CASE WHEN $6='size' THEN storage_used END DESC,CASE WHEN $6='date' THEN created_at END DESC,username,id LIMIT $2 OFFSET $3`, search, pageSize+1, offset, q.Get("role"), q.Get("active"), q.Get("sort"))
	if err != nil {
		return Page[Account]{}, accountError(err)
	}
	page, err := collectPage(rows, func(row pgx.CollectableRow) (Account, error) { return readAccount(row) })
	if err != nil {
		return Page[Account]{}, accountError(err)
	}
	return page, nil
}

func (s *Service) overview(ctx context.Context) (Overview, error) {
	var data Overview
	var common, premium, admin int64
	err := s.db.QueryRow(ctx, `WITH accounts AS (
		SELECT COUNT(*) AS total, COALESCE(SUM(storage_used), 0)::text AS used,
			COALESCE(round(AVG(storage_used)), 0)::text AS average_used,
			COUNT(*) FILTER (WHERE role = 'common') AS common,
			COUNT(*) FILTER (WHERE role = 'premium') AS premium,
			COUNT(*) FILTER (WHERE role = 'admin') AS admin
		FROM effective_users
	), links AS (SELECT COUNT(*) AS total FROM share_links),
	dirs AS (SELECT COUNT(*) AS total FROM shared_directories)
	SELECT accounts.total, used, average_used, links.total,
		COALESCE(links.total::float8 / NULLIF(accounts.total, 0), 0), dirs.total,
		COALESCE(dirs.total::float8 / NULLIF(accounts.total, 0), 0), common, premium, admin,
		(SELECT COALESCE(jsonb_agg(jsonb_build_object('id', leaders.id, 'username', leaders.username,
			'storage_used', leaders.storage_used::text) ORDER BY leaders.storage_used DESC, leaders.id), '[]'::jsonb)
		FROM (SELECT id, username, storage_used FROM users WHERE storage_used > 0
			ORDER BY storage_used DESC, id LIMIT 5) leaders)
	FROM accounts, links, dirs`).Scan(&data.Users, &data.StorageUsed, &data.AverageStorageUsed, &data.ShareLinks,
		&data.AverageShareLinks, &data.SharedDirectories, &data.AverageSharedDirectories, &common, &premium, &admin,
		&data.StorageLeaders)
	if err != nil {
		return Overview{}, apperror.WrapInternal("расчёт сводки", err)
	}
	err = s.db.QueryRow(ctx, `WITH dates AS (
 SELECT current_date - n AS day FROM generate_series(0, 13) n
 ), registrations AS (
 SELECT created_at::date AS day, count(*) AS total FROM users WHERE created_at >= current_date-13 GROUP BY 1
 ), uploads AS (
 SELECT created_at::date AS day, count(*) AS total FROM files WHERE created_at >= current_date-13 GROUP BY 1
 )
 SELECT (SELECT count(*) FROM users WHERE activated),
 (SELECT count(*) FROM files WHERE deleted_at IS NULL),
 (SELECT count(*) FROM feedback WHERE status='new'),
 jsonb_agg(jsonb_build_object('day',dates.day,'registrations',coalesce(registrations.total,0),
 'uploads',coalesce(uploads.total,0)) ORDER BY dates.day)
 FROM dates LEFT JOIN registrations USING(day) LEFT JOIN uploads USING(day)`).Scan(&data.Active, &data.Files, &data.Unread, &data.Activity)
	if err != nil {
		return Overview{}, err
	}
	data.Roles = map[access.AccountRole]int64{access.AccountRoleCommon: common, access.AccountRolePremium: premium, access.AccountRoleAdmin: admin}
	data.RolePercentages = make(map[access.AccountRole]float64, len(data.Roles))
	for role, count := range data.Roles {
		data.RolePercentages[role] = 0
		if data.Users > 0 {
			data.RolePercentages[role] = 100 * float64(count) / float64(data.Users)
		}
	}
	return data, nil
}

func directoryPath(ctx context.Context, db querier, owner, directory string) ([]Breadcrumb, error) {
	rows, err := db.Query(ctx, `WITH RECURSIVE path AS (
		SELECT id, name, parent_id, owner_id, type, 0 AS depth, ARRAY[id] AS seen
		FROM directories
		WHERE deleted_at IS NULL AND (id = NULLIF($2, '')::uuid OR
			($2 = '' AND owner_id = $1 AND type = 'root' AND parent_id IS NULL))
		UNION ALL
		SELECT d.id, d.name, d.parent_id, d.owner_id, d.type, p.depth + 1, p.seen || d.id
		FROM path p JOIN directories d ON d.id = p.parent_id
		WHERE d.deleted_at IS NULL AND NOT d.id = ANY(p.seen)
	)
	SELECT id, name FROM path WHERE EXISTS (
		SELECT 1 FROM path WHERE parent_id IS NULL AND type = 'root' AND owner_id = $1
	) ORDER BY depth DESC`, owner, directory)
	if err != nil {
		return nil, apperror.WrapInternal("поиск пути к папке", err)
	}
	path, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Breadcrumb])
	if err != nil {
		return nil, apperror.WrapInternal("чтение пути к папке", err)
	}
	if len(path) == 0 {
		return nil, apperror.NotFound("папка не найдена в этом хранилище")
	}
	return path, nil
}

func (s *Service) contents(ctx context.Context, owner, directory string, offset int, q url.Values) (Contents, error) {
	tx, err := s.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return Contents{}, apperror.WrapInternal("чтение дерева директорий", err)
	}
	defer tx.Rollback(ctx)
	path, err := browsePath(ctx, tx, owner, directory, q.Get("mode"), "")
	if err != nil {
		return Contents{}, err
	}
	return listEntries(ctx, tx, owner, path, q, offset)
}

func (s *Service) audit(ctx context.Context, action, target string, offset int) (Page[AuditEvent], error) {
	rows, err := s.db.Query(ctx, `SELECT id::text, actor_id, actor_username, action, target_id, details, created_at
		FROM admin_audit WHERE ($1 = '' OR action = $1) AND ($2 = '' OR target_id = NULLIF($2, '')::uuid)
		ORDER BY id DESC LIMIT $3 OFFSET $4`, action, target, pageSize+1, offset)
	if err != nil {
		return Page[AuditEvent]{}, apperror.WrapInternal("чтение журнала действий", err)
	}
	page, err := collectPage(rows, pgx.RowToStructByPos[AuditEvent])
	if err != nil {
		return Page[AuditEvent]{}, apperror.WrapInternal("чтение журнала действий", err)
	}
	return page, nil
}

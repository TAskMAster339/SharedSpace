package search

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"sharedspace/internal/access"
	"sharedspace/internal/database"
	"sharedspace/internal/dirs"
)

func searchTestDB(t *testing.T, upgrade bool) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL is required for PostgreSQL search/sort integration")
	}
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	schema := "search_test_" + uuid.NewString()[:8]
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	config.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { pool.Close(); admin.Exec(ctx, "DROP SCHEMA "+quoted+" CASCADE"); admin.Close(ctx) })
	migrationDir := "../database/migrations"
	if upgrade {
		previous := t.TempDir()
		entries, err := os.ReadDir(migrationDir)
		if err != nil {
			t.Fatal(err)
		}
		for _, e := range entries {
			if strings.HasSuffix(e.Name(), ".up.sql") && e.Name() < "021" {
				data, err := os.ReadFile(filepath.Join(migrationDir, e.Name()))
				if err != nil {
					t.Fatal(err)
				}
				if err = os.WriteFile(filepath.Join(previous, e.Name()), data, 0600); err != nil {
					t.Fatal(err)
				}
			}
		}
		if err := database.Migrate(ctx, pool, previous); err != nil {
			t.Fatal(err)
		}
	} else if err := database.Migrate(ctx, pool, migrationDir); err != nil {
		t.Fatal(err)
	}
	return pool
}
func fid(n int) string { return uuid.NewSHA1(uuid.NameSpaceOID, []byte(fmt.Sprint(n))).String() }
func TestSearchIntegration(t *testing.T) {
	pool := searchTestDB(t, true)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	for n := 1; n <= 3; n++ {
		_, err := pool.Exec(ctx, `INSERT INTO users(id,username,email,password_hash,storage_quota,storage_used,activated) VALUES($1,$2,$3,'test',1000000,0,true)`, fid(n), fmt.Sprintf("report-user-%d", n), fmt.Sprintf("person%d@example.com", n))
		if err != nil {
			t.Fatal(err)
		}
	}
	for _, d := range []struct {
		id, owner, parent int
		name              string
		deleted           bool
	}{{10, 1, 0, "root one", false}, {20, 2, 0, "root two", false}, {30, 3, 0, "root three", false}, {11, 1, 10, "report own", false}, {21, 2, 20, "report share", false}, {22, 2, 20, "private secret", false}, {23, 2, 22, "report nested", false}, {24, 2, 21, "report blocked", false}, {25, 2, 20, "deleted ancestor", true}, {26, 2, 25, "report hidden parent", false}} {
		var parent any
		if d.parent != 0 {
			parent = fid(d.parent)
		}
		var deleted any
		if d.deleted {
			deleted = time.Now()
		}
		kind := "regular"
		if d.parent == 0 {
			kind = "root"
		}
		if _, err := pool.Exec(ctx, `INSERT INTO directories(id,name,owner_id,parent_id,type,deleted_at) VALUES($1,$2,$3,$4,$5,$6)`, fid(d.id), d.name, fid(d.owner), parent, kind, deleted); err != nil {
			t.Fatal(err)
		}
	}
	for _, n := range []int{21, 23, 24, 26} {
		if _, err := pool.Exec(ctx, `INSERT INTO shared_directories(id,directory_id,owner_id) VALUES($1,$2,$3)`, fid(n+1000), fid(n), fid(2)); err != nil {
			t.Fatal(err)
		}
	}
	for _, n := range []int{21, 23, 26} {
		if _, err := pool.Exec(ctx, `INSERT INTO shared_directory_members(shared_directory_id,user_id,role) VALUES($1,$2,'viewer')`, fid(n+1000), fid(1)); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := pool.Exec(ctx, `INSERT INTO shared_directory_members(shared_directory_id,user_id,role) VALUES($1,$2,'editor')`, fid(1021), fid(3)); err != nil {
		t.Fatal(err)
	}
	for _, f := range []struct {
		id, parent int
		name       string
		deleted    bool
	}{{101, 11, "report.gif", false}, {102, 21, "report-shared.gif", false}, {103, 22, "report-secret.gif", false}, {104, 23, "report-nested.gif", false}, {105, 24, "report-blocked.gif", false}, {106, 11, "report-trash.gif", true}, {107, 26, "report-hidden-parent.gif", false}, {108, 11, "100%_name.gif", false}, {109, 11, "1000Xname.gif", false}, {110, 11, "my?.gif", false}, {111, 11, "Отчёт🎈.GIF", false}, {112, 11, "a|b.txt", false}} {
		var deleted any
		if f.deleted {
			deleted = time.Now()
		}
		if _, err := pool.Exec(ctx, `INSERT INTO files(id,directory_id,owner_id,filename,extension,mime_type,size,object_key,deleted_at,created_at,updated_at) VALUES($1,$2,$3,$4,'gif','image/gif',$5,$6,$7,$8,$9)`, fid(f.id), fid(f.parent), fid(2), f.name, int64(f.id%3)*10, fmt.Sprintf("fixture-%d", f.id), deleted, time.Date(2020, 1, 1+f.id%3, 0, 0, 0, 0, time.UTC), time.Date(2025, 1, 1+f.id%2, 0, 0, 0, 0, time.UTC)); err != nil {
			t.Fatal(err)
		}
	}
	for i, name := range []string{"beta", "Альфа", "same"} {
		if _, err := pool.Exec(ctx, `INSERT INTO directories(id,name,owner_id,parent_id,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6)`, fid(31+i), name, fid(1), fid(11), time.Date(2020, 1, 1+i, 0, 0, 0, 0, time.UTC), time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)); err != nil {
			t.Fatal(err)
		}
	}
	if err := database.Migrate(ctx, pool, "../database/migrations"); err != nil {
		t.Fatal(err)
	}
	svc := NewService(NewRepository(pool), access.NewChecker(pool, access.NewRepository()))
	r, err := svc.Search(ctx, fid(1), Params{Query: "report"})
	if err != nil {
		t.Fatal(err)
	}
	names := map[string]bool{}
	for _, f := range r.Files.Items {
		if f.Permissions == nil || !f.Permissions.View {
			t.Fatalf("missing view permission: %+v", f)
		}
		if f.Name == "report-shared.gif" && f.Permissions.Delete {
			t.Fatal("viewer received mutation permissions")
		}
		names[f.Name] = true
	}
	if len(names) != 3 || !names["report.gif"] || !names["report-shared.gif"] || !names["report-nested.gif"] {
		t.Fatalf("visibility leak or missing share: %v", names)
	}
	for _, d := range r.Directories.Items {
		if strings.Contains(d.Name, "blocked") || strings.Contains(d.Name, "hidden") {
			t.Fatal("inaccessible directory leaked")
		}
		if d.ID == fid(23) && d.ParentName != "" {
			t.Fatal("private ancestor name leaked")
		}
	}
	for _, user := range r.Users.Items {
		if user.ID == fid(1) {
			t.Fatal("search returned requester")
		}
	}
	for _, tc := range []struct {
		q    string
		want int
	}{{"/f *.gif", 7}, {"/f 100%", 1}, {`/f my\?.gif`, 1}, {"/f '*.gif' OR 1=1", 0}, {"/f Отчёт?*.gif", 1}} {
		r, err := svc.Search(ctx, fid(1), Params{Query: tc.q})
		if err != nil {
			t.Fatal(err)
		}
		if len(r.Files.Items) != tc.want {
			t.Fatalf("%q got %d want %d: %+v", tc.q, len(r.Files.Items), tc.want, r.Files.Items)
		}
	}
	// A cursor never caches access. Revocation takes effect on the next page.
	first, err := svc.Search(ctx, fid(1), Params{Query: "report", Type: "files", Limit: 1})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `DELETE FROM shared_directory_members WHERE user_id=$1`, fid(1)); err != nil {
		t.Fatal(err)
	}
	next, err := svc.Search(ctx, fid(1), Params{Query: "report", Type: "files", Limit: 1, FilesCursor: first.Files.NextCursor})
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range next.Files.Items {
		if f.ParentID != fid(11) {
			t.Fatal("revoked membership leaked next-page result")
		}
	}
	editor, err := svc.Search(ctx, fid(3), Params{Query: "report", Type: "files"})
	if err != nil {
		t.Fatal(err)
	}
	if len(editor.Files.Items) != 1 || editor.Files.Items[0].ID != fid(102) {
		t.Fatalf("editor visibility: %+v", editor.Files.Items)
	}
	owner, err := svc.Search(ctx, fid(2), Params{Query: "report", Type: "files"})
	if err != nil {
		t.Fatal(err)
	}
	if len(owner.Files.Items) != 4 {
		t.Fatalf("owner visibility: %+v", owner.Files.Items)
	}
	// Sorted cursor pages match the full SQL ordering, including equal keys.
	repo := dirs.NewRepository()
	for _, field := range []string{"name", "size", "created_at", "updated_at"} {
		for _, direction := range []string{"asc", "desc"} {
			p := dirs.ContentsPaginationParams{SortBy: field, Order: direction, FilesLimit: 2}
			got := []string{}
			for page := 0; page < 20; page++ {
				files, more, cursor, err := repo.FindSortedFiles(ctx, pool, fid(11), p)
				if err != nil {
					t.Fatal(err)
				}
				for _, f := range files {
					got = append(got, f.ID)
				}
				if !more {
					break
				}
				if cursor == p.FilesCursor {
					t.Fatal("cursor did not advance")
				}
				p.FilesCursor = cursor
			}
			column := map[string]string{"name": "lower(filename)", "size": "size", "created_at": "created_at", "updated_at": "updated_at"}[field]
			rows, err := pool.Query(ctx, `SELECT id FROM files WHERE directory_id=$1 AND deleted_at IS NULL ORDER BY `+column+" "+direction+",id "+direction, fid(11))
			if err != nil {
				t.Fatal(err)
			}
			expected := []string{}
			for rows.Next() {
				var id string
				if err := rows.Scan(&id); err != nil {
					t.Fatal(err)
				}
				expected = append(expected, id)
			}
			rows.Close()
			if strings.Join(got, ",") != strings.Join(expected, ",") {
				t.Fatalf("%s %s paginated %v expected %v", field, direction, got, expected)
			}
		}
	}
	for _, field := range []string{"name", "size", "created_at", "updated_at"} {
		for _, direction := range []string{"asc", "desc"} {
			p := dirs.ContentsPaginationParams{SortBy: field, Order: direction, DirsLimit: 1}
			got := []string{}
			for page := 0; page < 10; page++ {
				items, more, cursor, err := repo.FindSortedDirectories(ctx, pool, fid(11), p)
				if err != nil {
					t.Fatal(err)
				}
				for _, d := range items {
					got = append(got, d.ID)
				}
				if !more {
					break
				}
				p.DirsCursor = cursor
			}
			column := map[string]string{"name": "lower(name)", "size": "size_bytes", "created_at": "created_at", "updated_at": "updated_at"}[field]
			rows, err := pool.Query(ctx, `SELECT id FROM directories WHERE parent_id=$1 AND deleted_at IS NULL ORDER BY `+column+" "+direction+",id "+direction, fid(11))
			if err != nil {
				t.Fatal(err)
			}
			expected := []string{}
			for rows.Next() {
				var id string
				if err := rows.Scan(&id); err != nil {
					t.Fatal(err)
				}
				expected = append(expected, id)
			}
			rows.Close()
			if strings.Join(got, ",") != strings.Join(expected, ",") {
				t.Fatalf("folders %s %s: %v expected %v", field, direction, got, expected)
			}
		}
	}
	// Rollback/reapply indexes leaves pre-existing metadata and search behavior intact.
	for _, name := range []string{"021_search_indexes.down.sql", "021_search_indexes.up.sql"} {
		data, err := os.ReadFile(filepath.Join("../database/migrations", name))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, string(data)); err != nil {
			t.Fatal(err)
		}
	}
	var count int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM files`).Scan(&count); err != nil || count != 12 {
		t.Fatalf("migration changed files: %d %v", count, err)
	}
	if err := database.Migrate(ctx, pool, "../database/migrations"); err != nil {
		t.Fatal(err)
	}
}
func TestSearchFreshMigration(t *testing.T) {
	pool := searchTestDB(t, false)
	r, err := NewService(NewRepository(pool)).Search(context.Background(), fid(1), Params{Query: "empty"})
	if err != nil || len(r.Files.Items) != 0 {
		t.Fatal(r, err)
	}
}

func TestSearchIndexesSupportSubstring(t *testing.T) {
	pool := searchTestDB(t, false)
	ctx := context.Background()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	// Use a realistic selective predicate; an empty table legitimately prefers an existing B-tree.
	for _, query := range []string{
		`INSERT INTO users(id,username,email,password_hash,storage_quota,storage_used) VALUES ('` + fid(1) + `','owner','owner@example.test','test',1000000,0)`,
		`INSERT INTO users(username,email,password_hash,storage_quota,storage_used) SELECT md5(n::text),md5(n::text)||'@example.test','test',1000000,0 FROM generate_series(1,3000) n`,
		`INSERT INTO directories(id,name,owner_id,type) VALUES ('` + fid(10) + `','root','` + fid(1) + `','root')`,
		`INSERT INTO directories(name,owner_id,parent_id,type) SELECT CASE WHEN n=1 THEN 'report' ELSE md5(n::text) END,'` + fid(1) + `','` + fid(10) + `','regular' FROM generate_series(1,3000) n`,
		`INSERT INTO files(filename,extension,mime_type,size,object_key,directory_id,owner_id) SELECT CASE WHEN n=1 THEN 'report.txt' ELSE md5(n::text)||'.txt' END,'txt','text/plain',0,n::text,'` + fid(10) + `','` + fid(1) + `' FROM generate_series(1,3000) n`,
		// Model normal GIN maintenance after the bulk fixture load before comparing plans.
		`SELECT gin_clean_pending_list('idx_files_search_name'::regclass)`,
		`SELECT gin_clean_pending_list('idx_directories_search_name'::regclass)`,
		`SELECT gin_clean_pending_list('idx_users_search_username'::regclass)`,
		`ANALYZE files`, `ANALYZE directories`, `ANALYZE users`,
	} {
		if _, err := tx.Exec(ctx, query); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := tx.Exec(ctx, "SET LOCAL enable_seqscan=off"); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct{ query, index string }{
		{"SELECT id FROM files WHERE deleted_at IS NULL AND filename ILIKE '%report%'", "idx_files_search_name"},
		{"SELECT id FROM directories WHERE deleted_at IS NULL AND name ILIKE '%report%'", "idx_directories_search_name"},
		{"SELECT id FROM users WHERE username ILIKE '%report%'", "idx_users_search_username"},
	} {
		rows, err := tx.Query(ctx, "EXPLAIN "+tc.query)
		if err != nil {
			t.Fatal(err)
		}
		var plan strings.Builder
		for rows.Next() {
			var line string
			if err := rows.Scan(&line); err != nil {
				rows.Close()
				t.Fatal(err)
			}
			plan.WriteString(line)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(plan.String(), tc.index) {
			t.Fatalf("substring predicate cannot use %s: %s", tc.index, plan.String())
		}
	}
}

type planDB struct {
	pool *pgxpool.Pool
	sql  string
	args []any
}

func (d *planDB) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	d.sql, d.args = sql, args
	return d.pool.Query(ctx, sql, args...)
}
func TestSearchSelectiveQueryPlan(t *testing.T) {
	pool := searchTestDB(t, false)
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	for _, sql := range []string{
		`INSERT INTO users(id,username,email,password_hash,storage_quota,storage_used) VALUES ('` + fid(1) + `','owner','owner@example.test','test',1000000,0)`,
		`INSERT INTO directories(id,name,owner_id,type) VALUES ('` + fid(10) + `','root','` + fid(1) + `','root')`,
		`INSERT INTO directories(id,name,owner_id,parent_id,type) SELECT md5('dir-'||n::text)::uuid,CASE WHEN n%1000=0 THEN 'needle-'||n ELSE md5(n::text) END,'` + fid(1) + `','` + fid(10) + `','regular' FROM generate_series(1,3000) n`,
		`INSERT INTO files(filename,extension,mime_type,size,object_key,directory_id,owner_id) SELECT CASE WHEN n%20000=0 THEN 'needle-'||n||'.txt' ELSE md5(n::text)||'.txt' END,'txt','text/plain',0,n::text,md5('dir-'||(1+n%3000)::text)::uuid,'` + fid(1) + `' FROM generate_series(1,60000) n`,
		`SELECT gin_clean_pending_list('idx_files_search_name'::regclass)`,
		`SELECT gin_clean_pending_list('idx_directories_search_name'::regclass)`,
		`ANALYZE files`, `ANALYZE directories`, `ANALYZE shared_directories`, `ANALYZE shared_directory_members`,
	} {
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	db := &planDB{pool: pool}
	for _, kind := range []string{"files", "directories"} {
		items, err := NewRepository(db).Find(ctx, fid(1), kind, "%needle%", nil, 20)
		if err != nil || len(items) != 3 {
			t.Fatalf("%s items %d: %v", kind, len(items), err)
		}
		var plan string
		if err := pool.QueryRow(ctx, "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) "+db.sql, db.args...).Scan(&plan); err != nil {
			t.Fatal(err)
		}
		t.Logf("%s actual plan: %s", kind, plan)
		index := "idx_files_search_name"
		if kind == "directories" {
			index = "idx_directories_search_name"
		}
		if !strings.Contains(plan, index) {
			t.Errorf("selective %s search did not use %s", kind, index)
		}
	}
}

func TestPeopleRelevanceAndPagination(t *testing.T) {
	pool := searchTestDB(t, false)
	ctx := context.Background()
	for n, person := range []struct{ username, first, last, email string }{
		{"reviewer", "Review", "User", "reviewer@example.test"},
		{"rrinna", "Меркулова", "Меркулова", "va@example.test"},
		{"Vaweaf", "Someone", "User", "person2@example.test"},
		{"Vafeaw", "Vafeaw", "", "person3@example.test"},
		{"va", "Exact", "User", "person4@example.test"},
		{"alex", "Valeria", "Smith", "person5@example.test"},
		{"bob", "Alice", "Vance", "person6@example.test"},
		{"xxva", "Other", "User", "person7@example.test"},
		{"charlie", "Alva", "Smith", "person8@example.test"},
		{"aaron", "Other", "User", "moreva@example.test"},
		{"100%_literal", "Literal", "User", "literal@example.test"},
		{"100XX_literal", "Other", "User", "other@example.test"},
	} {
		if _, err := pool.Exec(ctx, `INSERT INTO users(id,username,first_name,second_name,email,password_hash,storage_quota,storage_used) VALUES($1,$2,$3,$4,$5,'test',1000000,0)`, fid(700+n), person.username, person.first, person.last, person.email); err != nil {
			t.Fatal(err)
		}
	}
	service := NewService(NewRepository(pool))
	p := Params{Query: "/u va", Limit: 2}
	var names []string
	for page := 0; page < 10; page++ {
		response, err := service.Search(ctx, fid(700), p)
		if err != nil {
			t.Fatal(err)
		}
		for _, person := range response.Users.Items {
			names = append(names, person.Username)
		}
		if response.Users.NextCursor == "" {
			break
		}
		p.UsersCursor = response.Users.NextCursor
	}
	want := []string{"va", "Vafeaw", "Vaweaf", "alex", "bob", "xxva", "charlie", "aaron", "rrinna"}
	if strings.Join(names, ",") != strings.Join(want, ",") {
		t.Fatalf("ranking/pagination: %v want %v", names, want)
	}
	response, err := service.Search(ctx, fid(700), Params{Query: "/u vaf", Limit: 1})
	if err != nil || len(response.Users.Items) != 1 || response.Users.Items[0].Username != "Vafeaw" {
		t.Fatal(response, err)
	}
	response, err = service.Search(ctx, fid(700), Params{Query: "/u 100%_"})
	if err != nil || len(response.Users.Items) != 1 || response.Users.Items[0].Username != "100%_literal" {
		t.Fatal(response, err)
	}
}

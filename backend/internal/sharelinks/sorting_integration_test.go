package sharelinks

import (
	"context"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
	"os"
	"sharedspace/internal/database"
	"strings"
	"testing"
	"time"
)

func TestPublicDirectorySortingIntegration(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL is required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	admin, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close(ctx)
	schema := "public_sort_" + uuid.NewString()[:8]
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+pgx.Identifier{schema}.Sanitize()); err != nil {
		t.Fatal(err)
	}
	defer admin.Exec(context.Background(), "DROP SCHEMA "+pgx.Identifier{schema}.Sanitize()+" CASCADE")
	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	config.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if err = database.Migrate(ctx, pool, "../database/migrations"); err != nil {
		t.Fatal(err)
	}
	owner, root, folder, outside := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	if _, err = pool.Exec(ctx, `INSERT INTO users(id,username,email,password_hash,storage_quota,storage_used) VALUES($1,'owner','owner@example.test','test',1000000,0)`, owner); err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `INSERT INTO directories(id,name,owner_id,type) VALUES($1,'root',$2,'root')`, root, owner); err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `INSERT INTO directories(id,name,owner_id,parent_id,type) VALUES($1,'Public',$2,$3,'regular'),($4,'Outside',$2,$3,'regular')`, folder, owner, root, outside); err != nil {
		t.Fatal(err)
	}
	for n, name := range []string{"z.txt", "a.txt", "a.txt"} {
		dir := uuid.NewString()
		if _, err = pool.Exec(ctx, `INSERT INTO directories(id,name,owner_id,parent_id,type,created_at,updated_at) VALUES($1,$2,$3,$4,'regular','2026-01-01','2026-01-02')`, dir, name+string(rune('0'+n)), owner, folder); err != nil {
			t.Fatal(err)
		}
		if _, err = pool.Exec(ctx, `INSERT INTO files(directory_id,owner_id,filename,extension,mime_type,size,object_key,created_at,updated_at) VALUES($1,$2,$3,'txt','text/plain',0,$4,'2026-01-01','2026-01-02')`, folder, owner, name, uuid.NewString()); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = pool.Exec(ctx, `INSERT INTO share_links(directory_id,token,access_type,created_by,is_active) VALUES($1,'public-sort-token','public',$2,true)`, folder, owner); err != nil {
		t.Fatal(err)
	}
	service := NewService(pool, NewRepository(), &mockStorage{}, nil)
	old, err := service.ResolveDirectory(ctx, "public-sort-token", "", false, ResolveDirectoryParams{FilesLimit: 1, DirsLimit: 1})
	if err != nil || len(old.Files) != 1 || !strings.Contains(old.NextFilesCursor, "|") || old.Files[0].UpdatedAt.IsZero() {
		t.Fatalf("legacy response changed: %+v %v", old, err)
	}
	for _, field := range []string{"name", "size", "created_at", "updated_at"} {
		for _, order := range []string{"asc", "desc"} {
			p := ResolveDirectoryParams{SortBy: field, Order: order, FilesLimit: 1, DirsLimit: 1}
			files, dirs := map[string]bool{}, map[string]bool{}
			var orderedFiles []DirectoryFileItem
			var orderedDirs []DirectorySubdir
			for page := 0; page < 4; page++ {
				response, err := service.ResolveDirectory(ctx, "public-sort-token", "", false, p)
				if err != nil {
					t.Fatal(field, order, err)
				}
				for _, f := range response.Files {
					orderedFiles = append(orderedFiles, f)
					if files[f.ID] {
						t.Fatal("duplicate sorted file")
					}
					files[f.ID] = true
				}
				for _, d := range response.Subdirectories {
					orderedDirs = append(orderedDirs, d)
					if dirs[d.ID] {
						t.Fatal("duplicate sorted directory")
					}
					dirs[d.ID] = true
				}
				if page == 0 {
					bad := p
					bad.Order = map[string]string{"asc": "desc", "desc": "asc"}[order]
					bad.FilesCursor = response.NextFilesCursor
					if _, err := service.ResolveDirectory(ctx, "public-sort-token", "", false, bad); err == nil {
						t.Fatal("wrong sort cursor accepted")
					}
				}
				p.FilesCursor, p.DirsCursor = response.NextFilesCursor, response.NextDirsCursor
				if p.FilesCursor == "" && p.DirsCursor == "" {
					break
				}
			}

			for index := 1; index < len(orderedFiles); index++ {
				a, b := orderedFiles[index-1], orderedFiles[index]
				left, right := a.ID, b.ID
				if field == "name" {
					left, right = strings.ToLower(a.Filename)+left, strings.ToLower(b.Filename)+right
				}
				if (order == "asc" && left >= right) || (order == "desc" && left <= right) {
					t.Fatalf("wrong file order for %s %s", field, order)
				}
			}
			for index := 1; index < len(orderedDirs); index++ {
				a, b := orderedDirs[index-1], orderedDirs[index]
				left, right := a.ID, b.ID
				if field == "name" {
					left, right = strings.ToLower(a.Name)+left, strings.ToLower(b.Name)+right
				}
				if (order == "asc" && left >= right) || (order == "desc" && left <= right) {
					t.Fatalf("wrong directory order for %s %s", field, order)
				}
			}
			if len(files) != 3 || len(dirs) != 3 {
				t.Fatalf("missing sorted entries: %s %s %d %d", field, order, len(files), len(dirs))
			}
		}
	}
	p := ResolveDirectoryParams{SortBy: "name", FilesLimit: 1}
	if _, err = service.ResolveDirectory(ctx, "public-sort-token", "", false, ResolveDirectoryParams{SortBy: "name", SubDirID: outside}); err == nil {
		t.Fatal("escaped link root")
	}
	if _, err = pool.Exec(ctx, `UPDATE share_links SET access_type='authenticated' WHERE token='public-sort-token'`); err != nil {
		t.Fatal(err)
	}
	if _, err = service.ResolveDirectory(ctx, "public-sort-token", "", false, p); err == nil {
		t.Fatal("authentication bypass")
	}
	if _, err = service.ResolveDirectory(ctx, "public-sort-token", "", true, p); err != nil {
		t.Fatal(err)
	}
	hash, _ := bcrypt.GenerateFromPassword([]byte("test-password"), bcrypt.MinCost)
	if _, err = pool.Exec(ctx, `UPDATE share_links SET access_type='public',password_hash=$1 WHERE token='public-sort-token'`, string(hash)); err != nil {
		t.Fatal(err)
	}
	if _, err = service.ResolveDirectory(ctx, "public-sort-token", "wrong", false, p); err == nil {
		t.Fatal("password bypass")
	}
	if _, err = service.ResolveDirectory(ctx, "public-sort-token", "test-password", false, p); err != nil {
		t.Fatal(err)
	}
	for _, sql := range []string{`UPDATE share_links SET expires_at=now()-interval '1 hour' WHERE token='public-sort-token'`, `UPDATE share_links SET expires_at=NULL,is_active=false WHERE token='public-sort-token'`} {
		if _, err = pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
		if _, err = service.ResolveDirectory(ctx, "public-sort-token", "test-password", false, p); err == nil {
			t.Fatal("inactive or expired link accepted")
		}
	}
}

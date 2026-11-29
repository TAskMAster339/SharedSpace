package sharing

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"sharedspace/internal/access"
	"sharedspace/internal/apperror"
	"sharedspace/internal/database"
)

func TestSharedMusicPostgres(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_URL to run PostgreSQL integration tests")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	admin, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close(context.Background())
	schema := "shared_music_" + uuid.NewString()[:8]
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err := admin.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if _, err := admin.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE"); err != nil {
			t.Error(err)
		}
	}()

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

	const migrations = "../database/migrations"
	previous := t.TempDir()
	scripts, err := filepath.Glob(filepath.Join(migrations, "*.up.sql"))
	if err != nil {
		t.Fatal(err)
	}
	for _, script := range scripts {
		name := filepath.Base(script)
		if name < "019_" {
			content, err := os.ReadFile(script)
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(previous, name), content, 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := database.Migrate(ctx, pool, previous); err != nil {
		t.Fatal(err)
	}

	owner, editor, manager, outsider := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	root, parent, existing, shared := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	for index, user := range []string{owner, editor, manager, outsider} {
		name := []string{"owner", "editor", "manager", "outsider"}[index]
		exec("INSERT INTO users (id, username, email, password_hash, storage_quota, storage_used) VALUES ($1,$2,$3,'test',1000000,0)", user, name, name+"@example.com")
	}
	exec("INSERT INTO directories (id, name, owner_id, type) VALUES ($1,'root',$2,'root')", root, owner)
	exec("INSERT INTO directories (id, name, owner_id, parent_id) VALUES ($1,'Общая',$2,$3), ($4,'Музыка',$2,$1)", parent, owner, root, existing)
	exec("INSERT INTO shared_directories (id, directory_id, owner_id) VALUES ($1,$2,$3)", shared, parent, owner)
	exec("INSERT INTO shared_directory_members (shared_directory_id, user_id, role) VALUES ($1,$2,'editor'), ($1,$3,'admin')", shared, editor, manager)
	if err := database.Migrate(ctx, pool, migrations); err != nil {
		t.Fatal(err)
	}

	repo := NewRepository()
	checker := access.NewChecker(pool, access.NewRepository())
	service := NewService(pool, repo, checker)
	for _, user := range []string{editor, outsider} {
		_, err := service.CreateMusicDirectory(ctx, user, shared)
		appErr, ok := apperror.From(err)
		if !ok || appErr.Code() != apperror.CodeForbidden {
			t.Fatalf("expected forbidden error, got %v", err)
		}
	}

	type result struct {
		folder MusicDirectoryResponse
		err    error
	}
	created := make(chan result, 2)
	for _, user := range []string{owner, manager} {
		go func() {
			folder, err := service.CreateMusicDirectory(ctx, user, shared)
			created <- result{folder, err}
		}()
	}
	first, second := <-created, <-created
	if first.err != nil || second.err != nil || first.folder != second.folder || first.folder.ID == existing || first.folder.Name != "Музыка (2)" {
		t.Fatalf("unexpected folders: %+v, %+v. Errors: %v, %v", first.folder, second.folder, first.err, second.err)
	}
	dirs, err := service.GetSharedWithMeStats(ctx, editor)
	if err != nil || len(dirs) != 1 || dirs[0].MusicDirectoryID == nil || *dirs[0].MusicDirectoryID != first.folder.ID {
		t.Fatalf("shared stats = %+v, %v", dirs, err)
	}
	info, err := checker.GetPermissions(ctx, editor, first.folder.ID)
	if err != nil || info == nil || !info.Upload || !info.CreateFolder || info.Invite {
		t.Fatalf("music folder permissions = %+v, %v", info, err)
	}
	if err := database.Migrate(ctx, pool, migrations); err != nil {
		t.Fatal(err)
	}
	down, err := os.ReadFile(filepath.Join(migrations, "019_shared_music.down.sql"))
	if err != nil {
		t.Fatal(err)
	}
	exec(string(down))
	var count int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM directories WHERE parent_id = $1", parent).Scan(&count); err != nil || count != 2 {
		t.Fatalf("folders after migration down: %d, %v", count, err)
	}
}

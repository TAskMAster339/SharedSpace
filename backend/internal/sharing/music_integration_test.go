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
	existingPhotos := uuid.NewString()
	existingVideo := uuid.NewString()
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
	exec("INSERT INTO directories (id, name, owner_id, parent_id) VALUES ($1,'Видео',$2,$3)", existingVideo, owner, root)
	exec("INSERT INTO directories (id, name, owner_id, parent_id) VALUES ($1,'Картинки',$2,$3)", existingPhotos, owner, root)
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
	var personalPhotoID, relocatedName string
	if err := pool.QueryRow(ctx, "SELECT id FROM directories WHERE parent_id = $1 AND is_photo_root", root).Scan(&personalPhotoID); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, "SELECT name FROM directories WHERE id = $1", existingPhotos).Scan(&relocatedName); err != nil || relocatedName != "Картинки (2)" {
		t.Fatalf("preexisting folder after migration = %q, %v", relocatedName, err)
	}
	for _, user := range []string{editor, outsider} {
		_, err := service.CreatePhotoDirectory(ctx, user, shared)
		appErr, ok := apperror.From(err)
		if !ok || appErr.Code() != apperror.CodeForbidden {
			t.Fatalf("expected forbidden error, got %v", err)
		}
	}
	photoFolder, err := service.CreatePhotoDirectory(ctx, manager, shared)
	if err != nil || photoFolder.Name != "Картинки" {
		t.Fatalf("shared photo folder = %+v, %v", photoFolder, err)
	}
	repeated, err := service.CreatePhotoDirectory(ctx, owner, shared)
	if err != nil || repeated != photoFolder {
		t.Fatalf("repeated photo folder = %+v, %v", repeated, err)
	}
	dirs, err = service.GetSharedWithMeStats(ctx, editor)
	if err != nil || len(dirs) != 1 || dirs[0].PhotoDirectoryID == nil || *dirs[0].PhotoDirectoryID != photoFolder.ID {
		t.Fatalf("photo folder stats = %+v, %v", dirs, err)
	}
	for _, user := range []string{editor, outsider} {
		if _, err := service.CreateVideoDirectory(ctx, user, shared); err == nil {
			t.Fatal("unauthorized video creation")
		}
	}
	exec("INSERT INTO directories (id,name,owner_id,parent_id) VALUES ($1,'Видео',$2,$3)", uuid.NewString(), owner, parent)
	videoFolder, err := service.CreateVideoDirectory(ctx, manager, shared)
	if err != nil || videoFolder.Name != "Видео (2)" {
		t.Fatalf("shared video: %+v %v", videoFolder, err)
	}
	if again, err := service.CreateVideoDirectory(ctx, owner, shared); err != nil || again != videoFolder {
		t.Fatalf("repeat: %+v %v", again, err)
	}
	dirs, err = service.GetSharedWithMeStats(ctx, editor)
	if err != nil || len(dirs) != 1 || dirs[0].VideoDirectoryID == nil || *dirs[0].VideoDirectoryID != videoFolder.ID {
		t.Fatalf("shared video stats: %+v %v", dirs, err)
	}
	secondParent, secondShare := uuid.NewString(), uuid.NewString()
	exec("INSERT INTO directories (id,name,owner_id,parent_id) VALUES ($1,'Другой раздел',$2,$3)", secondParent, owner, root)
	exec("INSERT INTO shared_directories (id,directory_id,owner_id) VALUES ($1,$2,$3)", secondShare, secondParent, owner)
	results := make(chan result, 2)
	for range 2 {
		go func() {
			folder, err := service.CreateVideoDirectory(ctx, owner, secondShare)
			results <- result{folder, err}
		}()
	}
	first, second = <-results, <-results
	if first.err != nil || second.err != nil || first.folder != second.folder || first.folder.ID == videoFolder.ID || first.folder.Name != "Видео" {
		t.Fatalf("concurrent video result: %+v %+v", first, second)
	}
	nestedShared := uuid.NewString()
	exec("INSERT INTO shared_directories (id, directory_id, owner_id) VALUES ($1,$2,$3)", nestedShared, photoFolder.ID, owner)
	if _, err := service.CreateMusicDirectory(ctx, owner, nestedShared); err == nil {
		t.Fatal("shared photo folder accepted an audio folder")
	}

	const insertFile = "INSERT INTO files (id, filename, extension, mime_type, object_key, directory_id, owner_id, size) VALUES ($1,$2,$3,$4,$1::uuid::text,$5,$6,1)"
	fileID := uuid.NewString()
	exec(insertFile, fileID, "test.png", "png", "image/png", personalPhotoID, owner)
	if _, err := pool.Exec(ctx, insertFile, uuid.NewString(), "test.pdf", "pdf", "application/pdf", personalPhotoID, owner); err == nil {
		t.Fatal("photo folder accepted a PDF")
	}
	var videoRoot, oldName string
	if err := pool.QueryRow(ctx, "SELECT id FROM directories WHERE parent_id=$1 AND is_video_root", root).Scan(&videoRoot); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, "SELECT name FROM directories WHERE id=$1", existingVideo).Scan(&oldName); err != nil || oldName != "Видео (2)" {
		t.Fatalf("old video directory: %q, %v", oldName, err)
	}
	if _, err := pool.Exec(ctx, insertFile, uuid.NewString(), "test.mp3", "mp3", "audio/mpeg", videoRoot, owner); err == nil {
		t.Fatal("video folder accepted audio")
	}
	clip := uuid.NewString()
	exec(insertFile, clip, "clip.mp4", "mp4", "video/mp4", videoRoot, owner)
	sharedDown, err := os.ReadFile(filepath.Join(migrations, "023_shared_video.down.sql"))
	if err != nil {
		t.Fatal(err)
	}
	exec(string(sharedDown))
	videoDown, err := os.ReadFile(filepath.Join(migrations, "022_video_directories.down.sql"))
	if err != nil {
		t.Fatal(err)
	}
	exec(string(videoDown))
	var preserved bool
	if err := pool.QueryRow(ctx, "SELECT d.purpose='general' AND f.object_key=$1 FROM directories d JOIN files f ON f.directory_id=d.id WHERE f.id=$2", clip, clip).Scan(&preserved); err != nil || !preserved {
		t.Fatalf("lost video after rollback: %v", err)
	}
	photoDown, err := os.ReadFile(filepath.Join(migrations, "020_photo_directories.down.sql"))
	if err != nil {
		t.Fatal(err)
	}
	exec(string(photoDown))
	var unchangedKey, purpose string
	if err := pool.QueryRow(ctx, "SELECT f.object_key, d.purpose FROM files f JOIN directories d ON d.id = f.directory_id WHERE f.id = $1", fileID).Scan(&unchangedKey, &purpose); err != nil || unchangedKey != fileID || purpose != "general" {
		t.Fatalf("image after migration down = %q, %q, %v", unchangedKey, purpose, err)
	}

	down, err := os.ReadFile(filepath.Join(migrations, "019_shared_music.down.sql"))
	if err != nil {
		t.Fatal(err)
	}
	exec(string(down))
	var count int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM directories WHERE parent_id = $1", parent).Scan(&count); err != nil || count != 5 {
		t.Fatalf("folders after migration down: %d, %v", count, err)
	}
}

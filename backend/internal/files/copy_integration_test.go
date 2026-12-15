package files

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"

	"sharedspace/internal/access"
	"sharedspace/internal/database"
	"sharedspace/internal/sharelinks"
	"sharedspace/internal/storage"
)

func TestCopyToPersonalStorageIntegration(t *testing.T) {
	dsn, endpoint := os.Getenv("TEST_DATABASE_URL"), os.Getenv("MINIO_ENDPOINT")
	if dsn == "" || endpoint == "" {
		t.Skip("set TEST_DATABASE_URL and MINIO_ENDPOINT for the copy integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	admin, err := pgx.Connect(ctx, dsn)
	mustDocument(t, err)
	defer admin.Close(context.Background())
	schema := "copy_test_" + uuid.NewString()[:8]
	_, err = admin.Exec(ctx, "CREATE SCHEMA "+schema)
	mustDocument(t, err)
	defer admin.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE")
	cfg, err := pgxpool.ParseConfig(dsn)
	mustDocument(t, err)
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	mustDocument(t, err)
	defer pool.Close()
	mustDocument(t, database.Migrate(ctx, pool, "../database/migrations"))

	store, err := storage.New(ctx, endpoint, os.Getenv("MINIO_ACCESS_KEY"), os.Getenv("MINIO_SECRET_KEY"),
		"copy-integration", endpoint, false, false, "")
	mustDocument(t, err)
	tracked := &copyTestStorage{StorageClient: store}
	t.Cleanup(func() {
		for _, k := range tracked.destinations {
			_ = store.Delete(context.Background(), k)
		}
	})
	var owner, recipient, root, source, child, empty, outside, sharedID string
	for name, id := range map[string]*string{"owner": &owner, "recipient": &recipient} {
		mustDocument(t, pool.QueryRow(ctx, `
			INSERT INTO users(username,email,password_hash,activated,storage_quota,storage_used)
			VALUES ($1,$2,'test',true,1048576,0) RETURNING id
		`, name, name+"@example.test").Scan(id))
	}
	mustDocument(t, pool.QueryRow(ctx, `
		INSERT INTO directories(name,owner_id,type) VALUES ('Root',$1,'root') RETURNING id
	`, recipient).Scan(&root))
	mustDocument(t, pool.QueryRow(ctx, `
		INSERT INTO directories(name,owner_id) VALUES ('Album',$1) RETURNING id
	`, owner).Scan(&source))
	mustDocument(t, pool.QueryRow(ctx, `
		INSERT INTO directories(name,owner_id) VALUES ('Other',$1) RETURNING id
	`, owner).Scan(&outside))
	for name, id := range map[string]*string{"Child": &child, "Empty": &empty} {
		mustDocument(t, pool.QueryRow(ctx, `
			INSERT INTO directories(name,owner_id,parent_id) VALUES ($1,$2,$3) RETURNING id
		`, name, owner, source).Scan(id))
	}
	mustDocument(t, pool.QueryRow(ctx, `
		INSERT INTO shared_directories(directory_id,owner_id) VALUES ($1,$2) RETURNING id
	`, source, owner).Scan(&sharedID))

	payload, objectKey, coverKey := makePNG(t), uuid.NewString(), previewPrefix+uuid.NewString()+".jpg"
	for _, key := range []string{objectKey, coverKey} {
		mustDocument(t, store.Upload(ctx, key, bytes.NewReader(payload), int64(len(payload)), "image/png"))
		defer store.Delete(context.Background(), key)
	}
	repo := NewRepository()
	file, err := repo.Save(ctx, pool, fileRecord{DirectoryID: child, OwnerID: owner, Filename: "Photo.png",
		Extension: "png", MimeType: "image/png", Size: int64(len(payload)), ObjectKey: objectKey})
	mustDocument(t, err)
	_, err = pool.Exec(ctx, `
		INSERT INTO file_previews(file_id,object_key,source_object_key,size,mime_type) VALUES($1,$2,$3,$4,'image/png')
	`, file.ID, coverKey, objectKey, len(payload))
	mustDocument(t, err)
	folderToken, fileToken := uuid.NewString(), uuid.NewString()
	hash, err := bcrypt.GenerateFromPassword([]byte("secret"), bcrypt.MinCost)
	mustDocument(t, err)
	_, err = pool.Exec(ctx, `
		INSERT INTO share_links(directory_id,token,access_type,created_by,password_hash)
		VALUES ($1,$2,'public',$3,$4)
	`, source, folderToken, owner, string(hash))
	mustDocument(t, err)
	_, err = pool.Exec(ctx, `
		INSERT INTO share_links(file_id,token,access_type,created_by) VALUES ($1,$2,'public',$3)
	`, file.ID, fileToken, owner)
	mustDocument(t, err)

	checker := access.NewChecker(pool, access.NewRepository())
	service := NewService(pool, repo, tracked, store, checker, sharelinks.NewRepository())
	_, err = service.Copy(ctx, recipient, CopyRequest{FileID: file.ID}, "")
	assertMediaHTTPError(t, err, http.StatusForbidden)
	_, err = service.Copy(ctx, recipient, CopyRequest{ShareToken: folderToken}, "")
	assertMediaHTTPError(t, err, http.StatusForbidden)
	_, err = service.Copy(ctx, recipient, CopyRequest{ShareToken: folderToken, DirectoryID: outside}, "secret")
	assertMediaHTTPError(t, err, http.StatusForbidden)
	_, err = service.Copy(ctx, recipient, CopyRequest{ShareToken: fileToken, FileID: file.ID}, "")
	assertMediaHTTPError(t, err, http.StatusBadRequest)

	_, err = pool.Exec(ctx, `
		INSERT INTO shared_directory_members (shared_directory_id,user_id,role) VALUES ($1,$2,'viewer')
	`, sharedID, recipient)
	mustDocument(t, err)

	tracked.failAt = 2
	if _, err := service.Copy(ctx, recipient, CopyRequest{ShareToken: folderToken}, "secret"); err == nil {
		t.Fatal("expected copy failure")
	}
	if _, err := store.Get(ctx, tracked.destinations[0]); err == nil {
		t.Fatal("object from failed copy still exists")
	}
	var count int
	mustDocument(t, pool.QueryRow(ctx, "SELECT count(*) FROM files WHERE owner_id=$1", recipient).Scan(&count))
	if count != 0 {
		t.Fatalf("failed copy published %d files", count)
	}
	mustDocument(t, pool.QueryRow(ctx, "SELECT count(*) FROM directories WHERE parent_id=$1 AND name='Album'", root).Scan(&count))
	if count != 0 {
		t.Fatal("failed copy published a directory")
	}
	tracked.failAt = 0

	_, err = pool.Exec(ctx, "UPDATE directories SET purpose='audio' WHERE id=$1", empty)
	mustDocument(t, err)
	_, err = pool.Exec(ctx, `
		INSERT INTO directory_covers (directory_id, original_key, preview_key) VALUES ($1,$2,$3)
	`, empty, objectKey, coverKey)
	mustDocument(t, err)

	_, err = pool.Exec(ctx, "INSERT INTO directories(name,owner_id,parent_id) VALUES ('Child',$1,$2)", recipient, source)
	mustDocument(t, err)

	copy1, err := service.Copy(ctx, recipient, CopyRequest{FileID: file.ID}, "")
	mustDocument(t, err)
	copy2, err := service.Copy(ctx, recipient, CopyRequest{ShareToken: fileToken}, "")
	mustDocument(t, err)
	folder, err := service.Copy(ctx, recipient, CopyRequest{ShareToken: folderToken}, "secret")
	mustDocument(t, err)
	if copy1.Name != "Photo.png" || copy2.Name != "Photo (2).png" || folder.Name != "Album" {
		t.Fatalf("unexpected copy names: %+v %+v %+v", copy1, copy2, folder)
	}
	mustDocument(t, pool.QueryRow(ctx, "SELECT count(*) FROM directories WHERE parent_id=$1 AND name IN ('Child','Empty','Child (2)')", folder.ID).Scan(&count))
	if count != 3 {
		t.Fatalf("only %d directories copied", count)
	}
	var copiedCover string
	mustDocument(t, pool.QueryRow(ctx, `
		SELECT cover.preview_key FROM directory_covers cover
		JOIN directories d ON d.id=cover.directory_id WHERE d.parent_id=$1 AND d.name='Empty'
	`, folder.ID).Scan(&copiedCover))
	if copiedCover == coverKey {
		t.Fatal("folder cover still refers to the source object")
	}
	copiedCoverBody, err := store.Get(ctx, copiedCover)
	mustDocument(t, err)
	copiedCoverBody.Close()
	saved, err := repo.FindByID(ctx, pool, copy1.ID)
	mustDocument(t, err)
	if saved.OwnerID != recipient || saved.DirectoryID != root || saved.ObjectKey == objectKey {
		t.Fatalf("copy not independent: %+v", saved)
	}

	for _, purpose := range []string{"audio", "image", "video"} {
		var mediaID string
		mustDocument(t, pool.QueryRow(ctx, `
			INSERT INTO directories(name, owner_id, parent_id, purpose)
			VALUES ($1, $2, $3, $4) RETURNING id
		`, purpose, owner, source, purpose).Scan(&mediaID))
		mediaToken := uuid.NewString()
		_, err = pool.Exec(ctx, `
			INSERT INTO share_links(directory_id, token, access_type, created_by)
			VALUES ($1, $2, 'public', $3)
		`, mediaID, mediaToken, owner)
		mustDocument(t, err)
		for _, request := range []CopyRequest{{ShareToken: mediaToken}, {ShareToken: folderToken, DirectoryID: mediaID}} {
			mediaCopy, err := service.Copy(ctx, recipient, request, "secret")
			mustDocument(t, err)
			var correct bool
			mustDocument(t, pool.QueryRow(ctx, `
				SELECT p.parent_id = $2 AND p.owner_id = $3 AND p.purpose = $4
					AND d.purpose = p.purpose AND (p.is_music_root OR p.is_video_root OR p.is_photo_root)
				FROM directories d JOIN directories p ON p.id = d.parent_id
				WHERE d.id = $1
			`, mediaCopy.ID, root, recipient, purpose).Scan(&correct))
			if !correct {
				t.Fatalf("wrong destination for %s", purpose)
			}
		}
	}
	share := sharelinks.NewService(pool, sharelinks.NewRepository(), store, checker)
	body, err := share.OpenCardImage(ctx, fileToken)
	mustDocument(t, err)
	image, err := io.ReadAll(body)
	body.Close()
	mustDocument(t, err)
	if !bytes.Equal(image, payload) {
		t.Fatal("wrong share card image")
	}
	_, err = pool.Exec(ctx, "UPDATE share_links SET is_active=false WHERE token=$1", fileToken)
	mustDocument(t, err)
	_, err = share.OpenCardImage(ctx, fileToken)
	assertMediaHTTPError(t, err, http.StatusNotFound)

	_, err = pool.Exec(ctx, "UPDATE users SET storage_quota=storage_used WHERE id=$1", recipient)
	mustDocument(t, err)
	_, err = service.Copy(ctx, recipient, CopyRequest{FileID: file.ID}, "")
	assertMediaHTTPError(t, err, http.StatusBadRequest)
	mustDocument(t, store.Delete(ctx, objectKey))
	read, err := store.Get(ctx, saved.ObjectKey)
	mustDocument(t, err)
	defer read.Close()
	data, err := io.ReadAll(read)
	mustDocument(t, err)
	if !bytes.Equal(data, payload) {
		t.Fatal("cloned file content changed")
	}
}

type copyTestStorage struct {
	StorageClient
	destinations []string
	failAt       int
}

func (s *copyTestStorage) Copy(ctx context.Context, source, destination string) error {
	s.destinations = append(s.destinations, destination)
	if s.failAt == len(s.destinations) {
		return errors.New("test copy failure")
	}
	return s.StorageClient.Copy(ctx, source, destination)
}

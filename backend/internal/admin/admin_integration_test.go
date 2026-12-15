package admin

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"sharedspace/internal/access"
	"sharedspace/internal/apperror"
	"sharedspace/internal/auth"
	"sharedspace/internal/database"
	"sharedspace/internal/files"
	"sharedspace/internal/middleware"
	"sharedspace/internal/sharelinks"
)

const (
	adminID       = "00000000-0000-4000-8000-000000000001"
	memberID      = "00000000-0000-4000-8000-000000000002"
	premiumID     = "00000000-0000-4000-8000-000000000003"
	disabledID    = "00000000-0000-4000-8000-000000000004"
	rootID        = "00000000-0000-4000-8000-000000000010"
	sharedID      = "00000000-0000-4000-8000-000000000011"
	fileID        = "00000000-0000-4000-8000-000000000012"
	foreignRootID = "00000000-0000-4000-8000-000000000013"
)

type testTokenParser struct{}

func (testTokenParser) ParseAccessToken(raw string) (*auth.Claims, error) {
	if _, err := uuid.Parse(raw); err != nil {
		return nil, err
	}
	return &auth.Claims{UserID: raw, Activated: true}, nil
}

type cleanupRecorder struct {
	files.StorageClient
	deleted []string
	fail    bool
}

func (s *cleanupRecorder) PresignedDownloadURL(_ context.Context, key string, ttl time.Duration, name string) (string, error) {
	if key != "test/original" || ttl != 5*time.Minute || name != "report.docx" {
		return "", errors.New("unexpected moderation signing parameters")
	}
	return "https://storage.example.net/private-download", nil
}

func (s *cleanupRecorder) Delete(_ context.Context, key string) error {
	if s.fail {
		return errors.New("test storage unavailable")
	}
	s.deleted = append(s.deleted, key)
	return nil
}

func testPool(t *testing.T) (context.Context, *pgxpool.Pool) {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_URL for PostgreSQL integration tests")
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	t.Cleanup(cancel)
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	schema := "admin_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err := conn.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = conn.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE")
		_ = conn.Close(context.Background())
	})
	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	config.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return ctx, pool
}

func execSQL(t *testing.T, ctx context.Context, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	if _, err := pool.Exec(ctx, sql, args...); err != nil {
		t.Fatal(err)
	}
}

func seedPreviousVersion(t *testing.T, ctx context.Context, pool *pgxpool.Pool) {
	t.Helper()
	previous := t.TempDir()
	paths, err := filepath.Glob("../database/migrations/*.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range paths {
		name := filepath.Base(path)
		if name >= "018_" {
			continue
		}
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(previous, name), data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := database.Migrate(ctx, pool, previous); err != nil {
		t.Fatal(err)
	}
	execSQL(t, ctx, pool, `
		INSERT INTO users (id, username, email, password_hash, activated, role, storage_quota, storage_used, share_links_count) VALUES
			('00000000-0000-4000-8000-000000000001','operator','operator@example.net','secret-hash',true,'admin',1000,0,0),
			('00000000-0000-4000-8000-000000000002','member','member@example.net','secret-hash',true,'common',1000,150,1),
			('00000000-0000-4000-8000-000000000003','premium-user','premium@example.net','secret-hash',true,'premium',1000,50,0),
			('00000000-0000-4000-8000-000000000004','disabled','disabled@example.net','secret-hash',false,'admin',1000,0,0);
		INSERT INTO directories (id, name, owner_id, parent_id, type, files_count) VALUES
			('00000000-0000-4000-8000-000000000010','root','00000000-0000-4000-8000-000000000002',NULL,'root',0),
			('00000000-0000-4000-8000-000000000011','Shared test','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000010','regular',1),
			('00000000-0000-4000-8000-000000000013','other root','00000000-0000-4000-8000-000000000003',NULL,'root',0);
		INSERT INTO shared_directories (id, directory_id, owner_id) VALUES
			('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000002');
		INSERT INTO shared_directory_members (shared_directory_id, user_id, role) VALUES
			('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000003','admin');
		INSERT INTO files (id, directory_id, owner_id, filename, extension, mime_type, size, object_key) VALUES
			('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000002','report.docx','docx','application/zip',100,'test/original');
		INSERT INTO share_links (file_id, token, access_type, created_by) VALUES
			('00000000-0000-4000-8000-000000000012','existing-public','public','00000000-0000-4000-8000-000000000002');
		INSERT INTO file_versions (file_id, number, object_key, size) VALUES
			('00000000-0000-4000-8000-000000000012',1,'test/previous-version',90);
		INSERT INTO document_edit_sessions (key, file_id, directory_id, base_object_key, pending_key, pending_size) VALUES
			(gen_random_uuid(),'00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000011','test/original','test/pending',105);
	`)
	for range 2 {
		if err := database.Migrate(ctx, pool, "../database/migrations"); err != nil {
			t.Fatal(err)
		}
	}
}

func adminRequest(t *testing.T, router http.Handler, actor, method, path string, body any, want int) *httptest.ResponseRecorder {
	t.Helper()
	var request bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&request).Encode(body); err != nil {
			t.Fatal(err)
		}
	}
	req := httptest.NewRequest(method, "/admin"+path, &request)
	if actor != "" {
		req.Header.Set("Authorization", "Bearer "+actor)
	}
	response := httptest.NewRecorder()
	router.ServeHTTP(response, req)
	if response.Code != want {
		t.Fatalf("%s %s: got %d, want %d: %s", method, path, response.Code, want, response.Body.String())
	}
	return response
}

func responseData[T any](t *testing.T, response *httptest.ResponseRecorder) T {
	t.Helper()
	var data T
	if err := json.Unmarshal(response.Body.Bytes(), &data); err != nil {
		t.Fatal(err)
	}
	return data
}

func TestAdminAPIOnExistingDatabase(t *testing.T) {
	ctx, pool := testPool(t)
	seedPreviousVersion(t, ctx, pool)
	execSQL(t, ctx, pool, "UPDATE users SET second_name = '' WHERE id = $1", memberID)
	store := &cleanupRecorder{}
	linkRepo := sharelinks.NewRepository()
	checker := access.NewChecker(pool, access.NewRepository())
	fileService := files.NewService(pool, files.NewRepository(), store, store, checker, linkRepo)
	service := NewService(pool, fileService)
	router := chi.NewRouter()
	router.Use(middleware.JWTAuth(testTokenParser{}))
	router.Route("/admin", NewHandler(service).Mount)

	adminRequest(t, router, "", "GET", "/session", nil, 401)
	for _, actor := range []string{memberID, premiumID, disabledID} {
		adminRequest(t, router, actor, "GET", "/session", nil, 403)
		adminRequest(t, router, actor, "GET", "/overview", nil, 403)
		adminRequest(t, router, actor, "PATCH", "/users/"+memberID, nil, 403)
		adminRequest(t, router, actor, "DELETE", "/users/"+memberID+"/files/"+fileID, nil, 403)
	}
	adminRequest(t, router, adminID, "GET", "/session", nil, 204)
	resp := adminRequest(t, router, adminID, "GET", "/overview", nil, 200)
	overview := responseData[Overview](t, resp)
	if overview.Users != 4 || overview.StorageUsed != "200" || overview.AverageStorageUsed != "50" ||
		overview.ShareLinks != 1 || overview.SharedDirectories != 1 ||
		overview.AverageSharedDirectories != 0.25 || overview.AverageShareLinks != 0.25 ||
		overview.RolePercentages[access.AccountRoleAdmin] != 50 || len(overview.StorageLeaders) != 2 ||
		overview.StorageLeaders[0].ID != memberID {
		t.Fatalf("unexpected overview: %+v", overview)
	}

	execSQL(t, ctx, pool, `INSERT INTO users(username, email, password_hash, storage_quota, storage_used)
		SELECT 'page-fixture-' || lpad(n::text, 2, '0'), 'page-fixture-' || n || '@example.net', 'fixture', 1000, 0
		FROM generate_series(1, 31) n`)
	pageOne := responseData[Page[Account]](t, adminRequest(t, router, adminID, "GET", "/users?q=page-fixture&page=1", nil, 200))
	pageTwo := responseData[Page[Account]](t, adminRequest(t, router, adminID, "GET", "/users?q=page-fixture&page=2", nil, 200))
	if len(pageOne.Items) != 30 || !pageOne.HasMore || len(pageTwo.Items) != 1 || pageTwo.HasMore ||
		pageTwo.Items[0].Username != "page-fixture-31" {
		t.Fatal("pagination dropped or duplicated a matching account")
	}

	resp = adminRequest(t, router, adminID, "GET", "/users?q=member%40example.net", nil, 200)
	if strings.Contains(resp.Body.String(), "secret-hash") || strings.Contains(resp.Body.String(), "password_hash") {
		t.Fatal("user listing exposed credentials")
	}
	accounts := responseData[Page[Account]](t, resp)
	if len(accounts.Items) != 1 || accounts.Items[0].ID != memberID || accounts.HasMore {
		t.Fatalf("unexpected page: %+v", accounts)
	}
	before := accounts.Items[0].AccountSettings
	after := before
	after.StorageQuota = 9007199254740993
	patch := AccountUpdate{Before: before, After: after}
	adminRequest(t, router, adminID, "PATCH", "/users/"+memberID, patch, 400)
	patch.Confirmed = true
	resp = adminRequest(t, router, adminID, "PATCH", "/users/"+memberID, patch, 200)
	if saved := responseData[Account](t, resp); saved.StorageQuota != after.StorageQuota || saved.SecondName == nil || *saved.SecondName != "" {
		t.Fatalf("unexpected saved account: %+v", saved)
	}
	adminRequest(t, router, adminID, "PATCH", "/users/"+memberID, patch, 409)

	emailUpdate := AccountUpdate{Before: after, After: after, Confirmed: true}
	emailUpdate.After.Email = "operator@example.net"
	adminRequest(t, router, adminID, "PATCH", "/users/"+memberID, emailUpdate, 409)
	execSQL(t, ctx, pool, `INSERT INTO refresh_tokens(user_id, token_hash, expires_at)
		VALUES ($1, 'fixture-refresh-hash', now() + interval '1 hour')`, memberID)
	execSQL(t, ctx, pool, `INSERT INTO email_tokens(user_id, token_hash, type, expires_at)
		VALUES ($1, 'fixture-email-hash', 'reset_password', now() + interval '1 hour')`, memberID)
	emailUpdate.After.Email = "NEW-MEMBER@EXAMPLE.NET"
	resp = adminRequest(t, router, adminID, "PATCH", "/users/"+memberID, emailUpdate, 200)
	if saved := responseData[Account](t, resp); saved.Email != "new-member@example.net" {
		t.Fatalf("unexpected email: %s", saved.Email)
	}
	var refreshRevoked, emailUsed bool
	if err := pool.QueryRow(ctx, `SELECT
		(SELECT revoked_at IS NOT NULL FROM refresh_tokens WHERE token_hash = 'fixture-refresh-hash'),
		(SELECT used_at IS NOT NULL FROM email_tokens WHERE token_hash = 'fixture-email-hash')`).
		Scan(&refreshRevoked, &emailUsed); err != nil || !refreshRevoked || !emailUsed {
		t.Fatalf("refresh revoked=%v email used=%v err=%v", refreshRevoked, emailUsed, err)
	}

	adminBefore := responseData[Page[Account]](t, adminRequest(t, router, adminID, "GET", "/users?q=operator", nil, 200)).Items[0].AccountSettings
	adminAfter := adminBefore
	adminAfter.Role = access.AccountRoleCommon
	adminRequest(t, router, adminID, "PATCH", "/users/"+adminID, AccountUpdate{Before: adminBefore, After: adminAfter, Confirmed: true}, 409)

	prefix := "/users/" + memberID
	root := responseData[Contents](t, adminRequest(t, router, adminID, "GET", prefix+"/contents", nil, 200))
	if len(root.Path) != 1 || root.Path[0].ID != rootID || len(root.Items) != 4 || root.Items[1].Name != "Видео" || root.Items[2].Name != "Картинки" {
		t.Fatalf("unexpected root: %+v", root)
	}
	adminRequest(t, router, adminID, "GET", prefix+"/contents?directory_id="+foreignRootID, nil, 404)
	folder := responseData[Contents](t, adminRequest(t, router, adminID, "GET", prefix+"/contents?directory_id="+sharedID, nil, 200))
	if len(folder.Items) != 1 || folder.Items[0].ID != fileID || len(folder.Path) != 2 {
		t.Fatalf("unexpected folder: %+v", folder)
	}
	contentPath := "/files/" + fileID + "/content?directory_id="
	for _, actor := range []string{memberID, premiumID, disabledID} {
		adminRequest(t, router, actor, "GET", prefix+contentPath+sharedID, nil, 403)
	}
	adminRequest(t, router, "", "GET", prefix+contentPath+sharedID, nil, 401)
	adminRequest(t, router, adminID, "GET", "/users/"+premiumID+contentPath+sharedID, nil, 404)
	adminRequest(t, router, adminID, "GET", prefix+contentPath+rootID, nil, 404)
	contentResponse := adminRequest(t, router, adminID, "GET", prefix+contentPath+sharedID, nil, 200)
	content := responseData[files.ModerationContent](t, contentResponse)
	if content.URL != "https://storage.example.net/private-download" || content.Filename != "report.docx" ||
		content.Size != 100 || contentResponse.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("unexpected moderation content: %+v", content)
	}

	url := prefix + "/files/" + fileID
	removal := FileRemoval{DirectoryID: sharedID, UpdatedAt: folder.Items[0].UpdatedAt}
	adminRequest(t, router, adminID, "DELETE", url, removal, 400)
	removal.Confirmed, removal.Reason = true, "Проверено обращение"
	adminRequest(t, router, adminID, "DELETE", "/users/"+premiumID+"/files/"+fileID, removal, 404)
	stale := removal
	stale.UpdatedAt = stale.UpdatedAt.Add(-time.Second)
	adminRequest(t, router, adminID, "DELETE", url, stale, 409)

	execSQL(t, ctx, pool, "ALTER TABLE admin_audit ADD CONSTRAINT test_reject_delete CHECK (action <> 'file_delete')")
	adminRequest(t, router, adminID, "DELETE", url, removal, 500)
	if len(store.deleted) != 0 {
		t.Fatalf("objects removed before database commit: %v", store.deleted)
	}
	execSQL(t, ctx, pool, "ALTER TABLE admin_audit DROP CONSTRAINT test_reject_delete")
	store.fail = true
	adminRequest(t, router, adminID, "DELETE", url, removal, 204)
	adminRequest(t, router, adminID, "DELETE", url, removal, 404)
	adminRequest(t, router, adminID, "GET", prefix+contentPath+sharedID, nil, 404)

	var used, filesCount, linksCount, queued, sessions int
	err := pool.QueryRow(ctx, `SELECT
		(SELECT storage_used FROM users WHERE id = $1),
		(SELECT files_count FROM directories WHERE id = $2),
		(SELECT share_links_count FROM users WHERE id = $1),
		(SELECT count(*) FROM file_version_cleanup WHERE eligible_at <= now()),
		(SELECT count(*) FROM document_edit_sessions)`, memberID, sharedID).
		Scan(&used, &filesCount, &linksCount, &queued, &sessions)
	if err != nil || used != 50 || filesCount != 0 || linksCount != 0 || queued != 3 || sessions != 0 {
		t.Fatalf("cleanup state used=%d files=%d links=%d queued=%d sessions=%d err=%v", used, filesCount, linksCount, queued, sessions, err)
	}
	published := sharelinks.NewService(pool, linkRepo, store, checker)
	_, err = published.Resolve(ctx, "existing-public", "", false)
	assertErrorCode(t, err, apperror.CodeNotFound)
	_, err = fileService.GetMetadata(ctx, memberID, fileID)
	assertErrorCode(t, err, apperror.CodeNotFound)
	_, err = fileService.GetMetadata(ctx, premiumID, fileID)
	assertErrorCode(t, err, apperror.CodeNotFound)

	store.fail = false
	fileService.CleanupModeratedObjects(ctx, []string{"test/original", "test/previous-version", "test/pending"})
	if len(store.deleted) != 3 {
		t.Fatalf("retry removed %v", store.deleted)
	}
	audit := responseData[Page[AuditEvent]](t, adminRequest(t, router, adminID, "GET", "/audit?action=file_delete&target_id="+fileID, nil, 200))
	if len(audit.Items) != 1 || audit.Items[0].TargetID != fileID || audit.Items[0].ActorID != adminID ||
		!strings.Contains(string(audit.Items[0].Details), removal.Reason) {
		t.Fatalf("unexpected audit: %+v", audit)
	}

	execSQL(t, ctx, pool, "UPDATE users SET role = 'admin' WHERE id = $1", premiumID)
	premiumBefore := responseData[Page[Account]](t, adminRequest(t, router, adminID, "GET", "/users?q=premium-user", nil, 200)).Items[0].AccountSettings
	premiumAfter := premiumBefore
	premiumAfter.Role = access.AccountRoleCommon
	var updates sync.WaitGroup
	results := make(chan error, 2)
	for target, update := range map[string]AccountUpdate{
		adminID:   {Before: adminBefore, After: adminAfter, Confirmed: true},
		premiumID: {Before: premiumBefore, After: premiumAfter, Confirmed: true},
	} {
		updates.Go(func() {
			_, err := service.updateAccount(ctx, adminID, target, update)
			results <- err
		})
	}
	updates.Wait()
	close(results)
	successes := 0
	for err := range results {
		if err == nil {
			successes++
		}
	}
	if successes != 1 {
		t.Fatalf("expected one concurrent demotion, got %d", successes)
	}
	var survivor string
	if err := pool.QueryRow(ctx, "SELECT id FROM users WHERE activated AND role='admin'").Scan(&survivor); err != nil {
		t.Fatal(err)
	}
	demoted := adminID
	if survivor == adminID {
		demoted = premiumID
	}
	adminRequest(t, router, demoted, "GET", "/session", nil, 403)
}

func assertErrorCode(t *testing.T, err error, code string) {
	t.Helper()
	appErr, ok := apperror.From(err)
	if !ok || appErr.Code() != code {
		t.Fatalf("want %s, got %v", code, err)
	}
}

func TestAdminOverviewEmpty(t *testing.T) {
	ctx, pool := testPool(t)
	if err := database.Migrate(ctx, pool, "../database/migrations"); err != nil {
		t.Fatal(err)
	}
	overview, err := NewService(pool, nil).overview(ctx)
	if err != nil || overview.Users != 0 || overview.StorageUsed != "0" || overview.AverageStorageUsed != "0" ||
		overview.AverageShareLinks != 0 || overview.AverageSharedDirectories != 0 || overview.StorageLeaders == nil {
		t.Fatalf("empty overview: %+v, %v", overview, err)
	}
	down, err := os.ReadFile("../database/migrations/018_admin_audit.down.sql")
	if err != nil {
		t.Fatal(err)
	}
	execSQL(t, ctx, pool, string(down))
	var journalExists bool
	if err := pool.QueryRow(ctx, "SELECT to_regclass('admin_audit') IS NOT NULL").Scan(&journalExists); err != nil || journalExists {
		t.Fatalf("journal after down migration exists=%v err=%v", journalExists, err)
	}

}

package dashboard

import (
	"context"
	"encoding/json"
	"github.com/go-chi/chi/v5"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"sharedspace/internal/auth"
	"sharedspace/internal/database"
)

func TestPersonalFilesAndOverview(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_URL for PostgreSQL integration tests")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	admin, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	schema := "usage_test_" + uuid.NewString()[:8]
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer func() {
		admin.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE")
		admin.Close(context.Background())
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
	if err := database.Migrate(ctx, pool, "../database/migrations"); err != nil {
		t.Fatal(err)
	}
	_, err = pool.Exec(ctx, `
 INSERT INTO users(id,username,email,password_hash,storage_quota,storage_used) VALUES
 (md5('1')::uuid,'usage-one','usage-one@example.com','test',2000,1000),
 (md5('2')::uuid,'usage-two','usage-two@example.com','test',2000,900);
 INSERT INTO directories(id,name,owner_id,parent_id,type) VALUES
 (md5('10')::uuid,'root',md5('1')::uuid,NULL,'root'),
 (md5('20')::uuid,'other-root',md5('2')::uuid,NULL,'root');
 INSERT INTO directories(id,name,owner_id,parent_id) VALUES
 (md5('11')::uuid,'Zulu',md5('1')::uuid,md5('10')::uuid),
 (md5('12')::uuid,'Alpha',md5('1')::uuid,md5('10')::uuid),
 (md5('13')::uuid,'Empty',md5('1')::uuid,md5('10')::uuid),
 (md5('14')::uuid,'Nested',md5('1')::uuid,md5('11')::uuid);
 INSERT INTO files(directory_id,owner_id,filename,extension,mime_type,size,object_key,deleted_at) VALUES
 (md5('10')::uuid,md5('1')::uuid,'root','txt','text/plain',100,'usage/root',NULL),
 (md5('11')::uuid,md5('1')::uuid,'a','txt','text/plain',200,'usage/a',NULL),
 (md5('12')::uuid,md5('1')::uuid,'b','txt','text/plain',50,'usage/b',NULL),
 (md5('14')::uuid,md5('1')::uuid,'nested','txt','text/plain',100,'usage/nested',NULL),
 (md5('20')::uuid,md5('1')::uuid,'shared','txt','text/plain',150,'usage/shared',NULL),
 (md5('11')::uuid,md5('1')::uuid,'trash','txt','text/plain',400,'usage/trash',now()),
 (md5('11')::uuid,md5('2')::uuid,'foreign','txt','text/plain',900,'usage/foreign',NULL);`)
	if err != nil {
		t.Fatal(err)
	}
	var userID, otherID string
	if err := pool.QueryRow(ctx, `SELECT md5('1')::uuid::text,md5('2')::uuid::text`).Scan(&userID, &otherID); err != nil {
		t.Fatal(err)
	}
	h := Handler{DB: pool}
	if _, err = h.pick(ctx, userID, "bad", "", ""); err == nil {
		t.Fatal("invalid type")
	}
	if _, err = h.pick(ctx, userID, "", "bad", ""); err == nil {
		t.Fatal("invalid last")
	}
	_, err = pool.Exec(ctx, `UPDATE directories SET deleted_at=now() WHERE name='Zulu';
 INSERT INTO shared_directories(directory_id,owner_id) VALUES(md5('12')::uuid,md5('1')::uuid);`)
	if err != nil {
		t.Fatal(err)
	}
	f, err := h.pick(ctx, userID, "document", "", "")
	if err != nil || f == nil || f.Name != "root" {
		t.Fatal(f, err)
	}
	if repeat, err := h.pick(ctx, userID, "", f.ID, ""); err != nil || repeat == nil || repeat.ID != f.ID {
		t.Fatal(repeat, err)
	}
	if empty, err := h.pick(ctx, otherID, "", "", ""); err != nil || empty != nil {
		t.Fatal(empty, err)
	}
	_, err = pool.Exec(ctx, `INSERT INTO files(directory_id,owner_id,filename,extension,mime_type,size,object_key) VALUES(md5('13')::uuid,md5('1')::uuid,'video','mp4','video/mp4',1,'video');
 INSERT INTO video_progress SELECT owner_id,id,object_key,42,1 FROM files WHERE object_key='video';
 INSERT INTO media_rooms SELECT id,gen_random_uuid(),owner_id,jsonb_build_object('File',(SELECT id FROM files WHERE object_key='usage/b'),'Joined',jsonb_build_object(owner_id::text,1)),now()+interval '1 minute' FROM directories WHERE name='Alpha';`)
	if err != nil {
		t.Fatal(err)
	}
	if next, err := h.pick(ctx, userID, "", f.ID, ""); err != nil || next == nil || next.Name != "video" {
		t.Fatal(next, err)
	}
	overview, err := h.overview(ctx, userID)
	if err != nil || !overview.HasFiles || !overview.HasFolder || len(overview.Sessions) != 1 || len(overview.Videos) != 1 || overview.Videos[0].Position != 42 {
		t.Fatal(overview, err)
	}
	other, err := h.overview(ctx, otherID)
	if err != nil || other.HasFiles || len(other.Sessions)+len(other.Videos)+len(other.Activity) != 0 {
		t.Fatal(other, err)
	}
	if _, err = pool.Exec(ctx, `INSERT INTO shared_directory_members(shared_directory_id,user_id,role) SELECT id,$1,'viewer' FROM shared_directories`, otherID); err != nil {
		t.Fatal(err)
	}
	if shared, err := h.pick(ctx, otherID, "", "", "accessible"); err != nil || shared == nil || shared.ID != overview.Sessions[0].ID {
		t.Fatal(shared, err)
	}
	if _, err := h.pick(ctx, otherID, "", "", "unknown"); err == nil {
		t.Fatal("invalid scope")
	}
	pin := func(uid, id, method string) error {
		req := httptest.NewRequest(method, "/", nil)
		route := chi.NewRouteContext()
		route.URLParams.Add("id", id)
		req = req.WithContext(context.WithValue(auth.SetClaims(ctx, &auth.Claims{UserID: uid}), chi.RouteCtxKey, route))
		return h.ChangePin(httptest.NewRecorder(), req)
	}
	dir := overview.Sessions[0].Directory
	if err := pin(otherID, dir, "PUT"); err != nil {
		t.Fatal(err)
	}
	if err := pin(otherID, f.Directory, "PUT"); err == nil {
		t.Fatal("pinned another user's private folder")
	}
	if pins, err := h.pins(ctx, otherID); err != nil || len(pins) != 1 || !pins[0].Shared {
		t.Fatal(pins, err)
	}
	if pins, err := h.pins(ctx, userID); err != nil || len(pins) != 0 {
		t.Fatal(pins, err)
	}
	member, err := h.overview(ctx, otherID)
	if err != nil || len(member.Sessions) != 1 || len(member.Activity) != 1 {
		t.Fatal(member, err)
	}
	if _, err = pool.Exec(ctx, "DELETE FROM shared_directory_members WHERE user_id=$1", otherID); err != nil {
		t.Fatal(err)
	}
	if file, err := h.pick(ctx, otherID, "", "", "accessible"); err != nil || file != nil {
		t.Fatal(file, err)
	}
	if pins, err := h.pins(ctx, otherID); err != nil || len(pins) != 0 {
		t.Fatal(pins, err)
	}
	if err := pin(otherID, dir, "DELETE"); err != nil {
		t.Fatal(err)
	}
	revoked, err := h.overview(ctx, otherID)
	if err != nil || len(revoked.Sessions)+len(revoked.Activity) != 0 {
		t.Fatal(revoked, err)
	}
	req := httptest.NewRequest("GET", "/files/random?type=image", nil)
	w := httptest.NewRecorder()
	if h.Random(w, req) == nil {
		t.Fatal("missing auth")
	}
	req = req.WithContext(auth.SetClaims(req.Context(), &auth.Claims{UserID: userID}))
	if err = h.Random(w, req); err != nil || w.Code != 204 {
		t.Fatal(w.Code, err)
	}
	w = httptest.NewRecorder()
	if err = h.Get(w, req); err != nil || w.Code != 200 {
		t.Fatal(w.Code, err)
	}

	if _, err = pool.Exec(ctx, `UPDATE files SET created_at='2024-02-28 22:30:00+00' WHERE object_key IN ('usage/root','usage/a','usage/nested','usage/trash','usage/shared')`); err != nil {
		t.Fatal(err)
	}
	day := time.Date(2028, 2, 29, 12, 0, 0, 0, time.UTC)
	if items, err := h.memories(ctx, userID, "Europe/Moscow", day); err != nil || len(items) != 1 || items[0].Name != "root" {
		t.Fatal(items, err)
	}
	if items, err := h.memories(ctx, userID, "UTC", day); err != nil || len(items) != 0 {
		t.Fatal(items, err)
	}
	layout := `{"left":["music","storage","recent","pins"],"right":["sessions","activity","memories","roulette","videos"],"hidden":["music"]}`
	save := httptest.NewRequest("PUT", "/dashboard/layout", strings.NewReader(layout)).WithContext(req.Context())
	if err = h.SaveLayout(httptest.NewRecorder(), save); err != nil {
		t.Fatal(err)
	}
	w = httptest.NewRecorder()
	var saved Overview
	if err = h.Get(w, req); err != nil || json.Unmarshal(w.Body.Bytes(), &saved) != nil || saved.Layout == nil || saved.Layout.Hidden[0] != "music" {
		t.Fatal(err, w.Body.String())
	}
	if _, err = pool.Exec(ctx, `INSERT INTO files(directory_id,owner_id,filename,extension,mime_type,size,object_key) SELECT md5('10')::uuid, md5('1')::uuid,'file-'||i,'txt','text/plain',1,'load/'||i FROM generate_series(1,10000) i`); err != nil {
		t.Fatal(err)
	}
	start := time.Now()
	if sample, err := h.pick(ctx, userID, "document", f.ID, ""); err != nil || sample == nil || sample.ID == f.ID {
		t.Fatal(sample, err)
	}
	t.Logf("personal draw with 10000 extra files: %v", time.Since(start))
}

func TestLayoutValidation(t *testing.T) {
	l := Layout{Left: []string{"music", "storage", "recent", "pins"}, Right: []string{"sessions", "activity", "memories", "roulette", "videos"}, Hidden: []string{}}
	if !l.valid() {
		t.Fatal("valid layout")
	}
	l.Hidden = []string{"unknown"}
	if l.valid() {
		t.Fatal("unknown")
	}
	l.Hidden = []string{}
	l.Left[0] = "storage"
	if l.valid() {
		t.Fatal("duplicate")
	}
}

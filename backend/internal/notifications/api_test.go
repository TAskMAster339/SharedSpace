package notifications

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/net/websocket"
	"net/http"
	"net/http/httptest"
	"os"
	"sharedspace/internal/auth"
	"sharedspace/internal/database"
	"sharedspace/internal/mailer"
	"sharedspace/internal/middleware"
	"strings"
	"testing"
	"time"
)

func TestInvalidRequests(t *testing.T) {
	s := Service{origin: "https://example.test"}
	w := httptest.NewRecorder()
	s.stream(w, httptest.NewRequest("GET", "/", nil))
	if w.Code != 403 {
		t.Fatal(w.Code)
	}
	w = httptest.NewRecorder()
	s.read(w, httptest.NewRequest("POST", "/", strings.NewReader(`{"id":1,"through":5}`)))
	if w.Code != 400 {
		t.Fatal(w.Code)
	}
	w = httptest.NewRecorder()
	s.save(w, httptest.NewRequest("PUT", "/", strings.NewReader(`{"app":{}}`)))
	if w.Code != 400 {
		t.Fatal(w.Code)
	}
}

type capture struct {
	mailer.Mailer
	to string
}

func (c *capture) Send(_ context.Context, to, _, _, _ string) error { c.to = to; return nil }
func TestInbox(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL required")
	}
	ctx := context.Background()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	schema := "inbox_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec("CREATE SCHEMA " + schema)
	defer exec("DROP SCHEMA " + schema + " CASCADE")
	if err := database.Migrate(ctx, db, "../database/migrations"); err != nil {
		t.Fatal(err)
	}
	migration := func(dir string) {
		b, e := os.ReadFile("../database/migrations/024_notifications." + dir + ".sql")
		if e != nil {
			t.Fatal(e)
		}
		exec(string(b))
	}
	migration("down")
	a, b, d, sd := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec(`INSERT INTO users(id,username,email,password_hash,storage_quota,storage_used,activated) VALUES($1,'alice','a@test','x',100,0,true),($2,'bob','b@test','x',100,0,true)`, a, b)
	exec("INSERT INTO directories(id,name,owner_id) VALUES($1,'Shared',$2)", d, a)
	exec("INSERT INTO shared_directories(id,directory_id,owner_id) VALUES($1,$2,$3)", sd, d, a)
	migration("up")
	exec("INSERT INTO directory_invitations(shared_directory_id,invited_user_id,invited_by,role) VALUES($1,$2,$3,'viewer')", sd, b, a)
	m := &capture{}
	s := Service{db: db, mail: m}
	list := func(uid string) string {
		r := httptest.NewRequest("GET", "/", nil)
		w := httptest.NewRecorder()
		s.list(w, r.WithContext(auth.SetClaims(ctx, &auth.Claims{UserID: uid})))
		if w.Code != 200 {
			t.Fatal(w.Body.String())
		}
		return w.Body.String()
	}
	if !strings.Contains(list(b), "alice") || strings.Contains(list(a), "alice") {
		t.Fatal(list(b), list(a))
	}
	if err := s.deliver(ctx); err != nil || m.to != "b@test" {
		t.Fatal(err, m.to)
	}
	exec("UPDATE directory_invitations SET status='accepted'")
	if !strings.Contains(list(b), `"unread":0`) || !strings.Contains(list(a), "accepted") {
		t.Fatal(list(b), list(a))
	}
	exec("SELECT notify_user($1,'edit',$2,$3)", a, a, d)
	exec("SELECT notify_user($1,'edit',$2,$3)", a, b, d)
	exec("SELECT notify_user($1,'edit',$2,$3)", a, b, d)
	if !strings.Contains(list(a), `"unread":2`) {
		t.Fatal(list(a))
	}
	request := func(handler http.HandlerFunc, uid string, body any, code int) {
		data, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest("POST", "/", strings.NewReader(string(data)))
		w := httptest.NewRecorder()
		handler(w, r.WithContext(auth.SetClaims(ctx, &auth.Claims{UserID: uid})))
		if w.Code != code {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	request(s.read, b, ReadRequest{Through: 3}, 204)
	request(s.read, a, ReadRequest{Through: 2}, 204)
	if !strings.Contains(list(a), `"unread":1`) {
		t.Fatal(list(a))
	}
	prefs := defaults()
	prefs.App["login"] = true
	prefs.Email["login"] = false
	prefs.Toasts = false
	request(s.save, b, prefs, 200)
	exec("SELECT notify_user($1,'login',NULL,NULL)", b)
	saved, err := s.preferences(ctx, b)
	if err != nil || saved.Toasts || saved.Email["login"] || !strings.Contains(list(b), `"kind":"login"`) {
		t.Fatal(err, saved, list(b))
	}
	exec("UPDATE notifications SET created_at=now()-interval '31 days' WHERE recipient=$1", b)
	if !strings.Contains(list(b), `"items":[]`) {
		t.Fatal(list(b))
	}
	exec("INSERT INTO shared_directory_members(shared_directory_id,user_id,role) VALUES($1,$2,'viewer')", sd, b)
	exec("UPDATE shared_directory_members SET role='editor' WHERE user_id=$1", b)
	if !strings.Contains(list(b), "Редактор") {
		t.Fatal(list(b))
	}
	exec("DELETE FROM shared_directory_members WHERE user_id=$1", b)
	if strings.Contains(list(b), "Shared") || !strings.Contains(list(b), "removed") {
		t.Fatal(list(b))
	}

	exec("INSERT INTO subscriptions(user_id,expires_at) VALUES($1,now()+interval '6 days')", a)
	for i, kind := range []string{"premium_week", "premium_day", "premium_expired"} {
		if i > 0 {
			exec("UPDATE subscriptions SET expires_at=now()+$1*interval '1 hour'", 2-i)
		}
		exec(subscriptionNotices)
		exec(subscriptionNotices)
		if strings.Count(list(a), kind) != 1 {
			t.Fatal(list(a))
		}
	}
}

type tokens struct{ auth.AuthService }

func (tokens) ParseAccessToken(raw string) (*auth.Claims, error) {
	if raw != "a" && raw != "b" {
		return nil, errors.New("invalid")
	}
	return &auth.Claims{UserID: raw}, nil
}

func TestStreamKeepsAccountsSeparate(t *testing.T) {
	s := Service{auth: tokens{}, origin: "https://example.test", clients: map[string]map[chan string]bool{}}
	server := httptest.NewServer(middleware.Logger(http.HandlerFunc(s.stream)))
	defer server.Close()
	dial := func(id, query string) *websocket.Conn {
		ws, err := websocket.Dial("ws"+strings.TrimPrefix(server.URL, "http")+query, "", s.origin)
		if err != nil {
			t.Fatal(err)
		}
		ws.SetDeadline(time.Now().Add(3 * time.Second))
		if err := websocket.Message.Send(ws, id); err != nil {
			t.Fatal(err)
		}
		var got string
		if err := websocket.Message.Receive(ws, &got); err != nil || got != "sync:" {
			t.Fatal(err, got)
		}
		return ws
	}
	a := dial("a", "")
	defer a.Close()
	b := dial("b", "?files=1")
	defer b.Close()
	s.broadcast("a", "files:personal")
	s.broadcast("b", "files:personal")
	var change string
	if err := websocket.Message.Receive(b, &change); err != nil || change != "files:personal" {
		t.Fatal(change, err)
	}
	s.broadcast("a", "invite:1")
	s.broadcast("b", "read:")
	for ws, want := range map[*websocket.Conn]string{a: "invite:1", b: "read:"} {
		var got string
		if err := websocket.Message.Receive(ws, &got); err != nil || got != want {
			t.Fatal(err, got)
		}
	}
}

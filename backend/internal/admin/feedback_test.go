package admin

import (
	"context"
	"errors"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"sharedspace/internal/middleware"
)

type mailRecorder struct {
	to, body string
	fail     bool
	count    int
}

func (m *mailRecorder) Send(_ context.Context, to, _, body, _ string) error {
	m.to = to
	m.body = body
	m.count++
	if m.fail {
		return errors.New("offline")
	}
	return nil
}
func TestFeedbackAndSharedFiles(t *testing.T) {
	ctx, pool := testPool(t)
	seedPreviousVersion(t, ctx, pool)
	h := NewHandler(NewService(pool, nil))
	mail := &mailRecorder{}
	h.SetMailer(mail)
	r := chi.NewRouter()
	r.Use(middleware.JWTAuth(testTokenParser{}))
	r.Route("/admin", h.Mount)
	submit := middleware.AppError(h.SubmitFeedback)
	post := func(body string, want int) {
		w := httptest.NewRecorder()
		submit(w, httptest.NewRequest("POST", "/feedback", strings.NewReader(body)))
		if w.Code != want {
			t.Fatalf("%d: %s", w.Code, w.Body.String())
		}
	}
	post(`{"user_id":"forged"}`, 400)
	body := `{"name":"Guest","email":"a@example.net","category":"bug","subject":"test","message":"secret"}`
	post(body, 200)
	if mail.to != "a@example.net" || strings.Contains(mail.body, "secret") {
		t.Fatal(mail)
	}
	adminRequest(t, r, "", "GET", "/feedback", nil, 401)
	adminRequest(t, r, memberID, "GET", "/feedback", nil, 403)
	adminRequest(t, r, adminID, "PATCH", "/feedback/1", StatusChange{Status: "read", Open: true}, 204)
	adminRequest(t, r, adminID, "POST", "/feedback/templates", Template{Title: "test", Message: "hello"}, 204)
	mail.fail = true
	reply := Reply{ID: uuid.NewString(), Message: "<body>", Resolve: true}
	send := func(code int) { adminRequest(t, r, adminID, "POST", "/feedback/1/replies", reply, code) }
	send(502)
	send(409)
	inbox := func() string { return adminRequest(t, r, adminID, "GET", "/feedback?q=test", nil, 200).Body.String() }
	if !strings.Contains(inbox(), `"failed"`) || !strings.Contains(inbox(), `"read"`) {
		t.Fatal(inbox())
	}
	mail.fail = false
	reply.ID = uuid.NewString()
	send(204)
	send(409)
	if mail.count != 3 || !strings.Contains(mail.body, "&lt;body&gt;") || !strings.Contains(inbox(), `"resolved"`) {
		t.Fatal(inbox())
	}
	post(body, 200)
	post(body, 200)
	post(body, 429)
	h.SetMailer(nil)
	reply.ID = uuid.NewString()
	send(503)
	id, err := h.service.createFeedback(ctx, disabledID, FeedbackInput{Name: "Test", Email: "disabled@example.net", Category: "idea", Subject: "test", Message: "No SMTP"})
	if err != nil {
		t.Fatal(err)
	}
	execSQL(t, ctx, pool, "DELETE FROM users WHERE id=$1", disabledID)
	var retained bool
	if err = pool.QueryRow(ctx, "SELECT user_id IS NULL AND NOT receipt_sent FROM feedback WHERE id=$1", id).Scan(&retained); err != nil || !retained {
		t.Fatal(retained, err)
	}
	adminRequest(t, r, adminID, "POST", "/feedback/templates", Template{ID: 1, Title: "changed", Message: "updated"}, 204)
	if !strings.Contains(inbox(), "updated") || !strings.Contains(inbox(), "body") {
		t.Fatal(inbox())
	}
	execSQL(t, ctx, pool, "UPDATE files SET owner_id=$1 WHERE id=$2", premiumID, fileID)
	ownedPath, err := browsePath(ctx, pool, premiumID, sharedID, "owned", fileID)
	if err != nil || len(ownedPath) != 2 {
		t.Fatal(ownedPath, err)
	}
	if _, err = browsePath(ctx, pool, memberID, sharedID, "owned", fileID); err == nil {
		t.Fatal("wrong owner")
	}
	if _, err = browsePath(ctx, pool, premiumID, foreignRootID, "owned", fileID); err == nil {
		t.Fatal("wrong directory")
	}
	path := "/users/" + premiumID + "/contents?mode="
	for _, mode := range []string{"owned", "shared&directory_id=" + sharedID, "shared"} {
		resp := adminRequest(t, r, adminID, "GET", path+mode, nil, 200)
		if !strings.Contains(resp.Body.String(), "Shared test") {
			t.Fatal(resp.Body.String())
		}
	}
	adminRequest(t, r, adminID, "GET", path+"shared&directory_id="+rootID, nil, 404)
	execSQL(t, ctx, pool, "DELETE FROM shared_directory_members WHERE user_id=$1", premiumID)
	adminRequest(t, r, adminID, "GET", path+"shared&directory_id="+sharedID, nil, 404)
	adminRequest(t, r, adminID, "GET", path+"owned", nil, 200)
	down, err := os.ReadFile("../database/migrations/028_feedback.down.sql")
	if err != nil {
		t.Fatal(err)
	}
	execSQL(t, ctx, pool, string(down))
	adminRequest(t, r, adminID, "GET", path+"owned", nil, 200)
}

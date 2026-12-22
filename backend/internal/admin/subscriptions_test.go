package admin

import (
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"sharedspace/internal/apperror"
	"sharedspace/internal/dirs"
	"sharedspace/internal/files"
	"sharedspace/internal/middleware"
	"sharedspace/internal/sharelinks"
	"sharedspace/internal/users"
)

func TestSubscriptionLifecycle(t *testing.T) {
	ctx, pool := testPool(t)
	seedPreviousVersion(t, ctx, pool)
	h := NewHandler(NewService(pool, nil))
	router := chi.NewRouter()
	router.Use(middleware.JWTAuth(testTokenParser{}))
	router.Route("/admin", func(r chi.Router) {
		r.Get("/plans", middleware.AppError(h.Plans))
		r.Get("/me", middleware.AppError(h.MySubscription))
		r.With(h.RequireSpace).Post("/move", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(204) })
		r.Group(h.Mount)
	})
	path := "/users/" + memberID + "/subscription"
	request := func(actor, method, path string, body any, status int) Subscription {
		res := adminRequest(t, router, actor, method, path, body, status)
		if status != 200 {
			return Subscription{}
		}
		return responseData[Subscription](t, res)
	}
	if p := responseData[Plans](t, adminRequest(t, router, memberID, "GET", "/plans", nil, 200)); p != (Plans{MonthlyPrice: -299, StorageGB: 100, SharedDirs: 50, ShareLinks: 10000}) {
		t.Fatal(p)
	}
	adminRequest(t, router, memberID, "PATCH", "/plans/premium", map[string]int{"monthly_price": 200}, 403)
	for _, price := range []int32{0, 300, -299} {
		adminRequest(t, router, adminID, "PATCH", "/plans/premium", map[string]int32{"monthly_price": price}, 200)
		if p := responseData[Plans](t, adminRequest(t, router, memberID, "GET", "/plans", nil, 200)); p.MonthlyPrice != price {
			t.Fatal(p)
		}
	}
	op := SubscriptionChange{Plan: "premium", Days: 30, OperationID: uuid.NewString()}
	request(memberID, "POST", path, op, 403)
	request(adminID, "POST", path, SubscriptionChange{Plan: "admin", Days: 1}, 400)
	for _, id := range []string{adminID, premiumID} {
		request(adminID, "POST", "/users/"+id+"/subscription", op, 409)
	}
	first := request(adminID, "POST", path, op, 200)
	if first.Role != "premium" || first.Quota != 100<<30 || len(first.History) != 1 {
		t.Fatal(first)
	}
	if _, quota, err := files.NewRepository().GetUserStorage(ctx, pool, memberID); err != nil || quota != 100<<30 {
		t.Fatal(quota, err)
	}
	if _, quota, err := dirs.NewRepository().GetSharedDirsStats(ctx, pool, memberID); err != nil || quota != 50 {
		t.Fatal(quota, err)
	}
	if _, quota, err := sharelinks.NewRepository().GetShareLinksStats(ctx, pool, memberID); err != nil || quota != 10000 {
		t.Fatal(quota, err)
	}
	firstName := "Test"
	profile, err := users.NewRepository().UpdateUserProfile(ctx, pool, memberID, users.UpdateProfileInput{FirstName: &firstName})
	if err != nil || profile.StorageQuota != 100<<30 {
		t.Fatal(profile.StorageQuota, err)
	}
	for _, bad := range []map[string]int{{}, {"storage_gb": 4}, {"storage_gb": 8388608}, {"shared_dirs_quota": 4}, {"share_links_quota": 99}, {"monthly_price": 123, "share_links_quota": -1}} {
		adminRequest(t, router, adminID, "PATCH", "/plans/premium", bad, 400)
	}
	changed := responseData[Plans](t, adminRequest(t, router, adminID, "PATCH", "/plans/premium", map[string]int{"storage_gb": 25, "shared_dirs_quota": 15, "share_links_quota": 250}, 200))
	if changed.MonthlyPrice != -299 {
		t.Fatal(changed)
	}
	for _, id := range []string{memberID, premiumID} {
		user, err := users.NewRepository().FindUserByID(ctx, pool, id)
		if err != nil || !user.Premium || user.StorageQuota != 25<<30 || user.ShareLinksQuota != 250 || user.SharedDirsQuota != 15 {
			t.Fatal(user.StorageQuota, err)
		}
	}
	execSQL(t, ctx, pool, "UPDATE users SET storage_quota=42949672960,storage_used=32212254720 WHERE id=$1", premiumID)
	request(premiumID, "POST", "/move", nil, 204)
	execSQL(t, ctx, pool, "UPDATE users SET storage_quota=1000 WHERE id=$1", premiumID)
	request(premiumID, "POST", "/move", nil, 409)
	adminRequest(t, router, adminID, "PATCH", "/plans/premium", map[string]int{"storage_gb": 100}, 200)
	request(premiumID, "POST", "/move", nil, 204)
	if retry := request(adminID, "POST", path, op, 200); len(retry.History) != 1 {
		t.Fatal(retry)
	}
	op.OperationID = uuid.NewString()
	next := request(adminID, "POST", path, op, 200)
	if next.ExpiresAt.Sub(*first.ExpiresAt) != 720*time.Hour {
		t.Fatal(next)
	}
	execSQL(t, ctx, pool, "UPDATE users SET storage_used=1500 WHERE id=$1", memberID)
	request(memberID, "POST", "/move", nil, 204)
	execSQL(t, ctx, pool, "UPDATE subscriptions SET expires_at=now() WHERE user_id=$1", memberID)
	expired := request(memberID, "GET", "/me", nil, 200)
	if expired.Role != "common" || expired.Quota != 1000 || expired.Used != 1500 {
		t.Fatal(expired)
	}
	request(memberID, "POST", "/move", nil, 409)
	op.OperationID = uuid.NewString()
	renewed := request(adminID, "POST", path, op, 200)
	if len(renewed.History) != 4 || renewed.History[0].Kind != "grant" {
		t.Fatal(renewed)
	}
	request(adminID, "POST", path, SubscriptionChange{Plan: "premium", Revoke: true}, 200)
	request(memberID, "POST", "/move", nil, 409)
	execSQL(t, ctx, pool, "UPDATE users SET storage_used=1000 WHERE id=$1", memberID)
	request(memberID, "POST", "/move", nil, 204)
	results := make(chan error, 2)
	for range 2 {
		go func() {
			results <- h.service.changeSubscription(ctx, adminID, memberID, SubscriptionChange{Plan: "premium", Days: 1, OperationID: uuid.NewString()})
		}()
	}
	for range 2 {
		if err := <-results; err != nil {
			t.Fatal(err)
		}
	}
	concurrent := request(adminID, "GET", path, nil, 200)
	if concurrent.History[0].Expires.Sub(concurrent.History[1].Expires) != 24*time.Hour {
		t.Fatal(concurrent)
	}
}

func TestAccountThemeAccess(t *testing.T) {
	ctx, pool := testPool(t)
	seedPreviousVersion(t, ctx, pool)
	svc := users.NewService(pool, users.NewRepository())
	profile := func(id, expected string) users.UserResponse {
		t.Helper()
		u, err := svc.GetMe(ctx, id)
		if err != nil || u.Theme != expected || !u.ThemeAccess[expected] {
			t.Fatalf("profile %s: %v %v %v", id, u.Theme, u.ThemeAccess, err)
		}
		return u
	}
	choose := func(id, theme string, allowed bool) {
		t.Helper()
		u, err := svc.UpdateMe(ctx, id, users.UpdateProfileRequest{Theme: &theme})
		if allowed {
			if err != nil || u.Theme != theme {
				t.Fatalf("select %s: %s %v", theme, u.Theme, err)
			}
		} else if e, ok := apperror.From(err); !ok || e.Status() != http.StatusForbidden {
			t.Fatalf("select %s: %v", theme, err)
		}
	}
	if profile(memberID, "classic").ThemeAccess["premium"] {
		t.Fatal("premium unlocked")
	}
	profile(premiumID, "premium")
	if u := profile(adminID, "premium"); !u.Premium || u.StorageQuota < 100<<30 {
		t.Fatal("missing admin benefits")
	}
	choose(adminID, "premium", true)
	execSQL(t, ctx, pool, "UPDATE users SET role='common' WHERE id=$1", adminID)
	if profile(adminID, "classic").Premium {
		t.Fatal("admin benefits retained after demotion")
	}
	execSQL(t, ctx, pool, "INSERT INTO subscriptions(user_id,expires_at) VALUES($1,now()+interval '1 day')", adminID)
	execSQL(t, ctx, pool, "UPDATE users SET role='admin' WHERE id=$1", adminID)
	execSQL(t, ctx, pool, "UPDATE users SET role='common' WHERE id=$1", adminID)
	profile(adminID, "premium")
	choose(memberID, "premium", false)
	choose(memberID, "unknown", false)
	choose(memberID, "winter", true)
	execSQL(t, ctx, pool, "UPDATE interface_themes SET visible=false WHERE id='winter'")
	if _, ok := profile(memberID, "classic").ThemeAccess["winter"]; ok {
		t.Fatal("hidden theme offered")
	}
	choose(memberID, "winter", false)
	execSQL(t, ctx, pool, "UPDATE interface_themes SET visible=true WHERE id='winter'")
	profile(memberID, "winter")
	execSQL(t, ctx, pool, "INSERT INTO subscriptions(user_id,expires_at) VALUES($1,now()+interval '1 day')", memberID)
	profile(memberID, "winter")
	choose(memberID, "premium", true)
	execSQL(t, ctx, pool, "UPDATE subscriptions SET started_at=now()-interval '2 days',expires_at=now()-interval '1 day' WHERE user_id=$1", memberID)
	profile(memberID, "classic")
	execSQL(t, ctx, pool, "UPDATE subscriptions SET expires_at=now()+interval '1 day' WHERE user_id=$1", memberID)
	profile(memberID, "premium")
	choose(premiumID, "classic", true)
	profile(premiumID, "classic")
	other, err := svc.GetUserByID(ctx, premiumID, memberID)
	if err != nil || other.Theme != "" || other.ThemeAccess != nil {
		t.Fatal("theme exposed to another account", err)
	}
}

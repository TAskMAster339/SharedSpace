package admin

import (
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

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
	if p := responseData[Plans](t, adminRequest(t, router, memberID, "GET", "/plans", nil, 200)); p.MonthlyPrice != -200 {
		t.Fatal(p)
	}
	adminRequest(t, router, memberID, "PATCH", "/plans/premium", Plans{200}, 403)
	for _, price := range []int32{0, 300, -200} {
		adminRequest(t, router, adminID, "PATCH", "/plans/premium", Plans{price}, 200)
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
	if _, quota, err := sharelinks.NewRepository().GetShareLinksStats(ctx, pool, memberID); err != nil || quota != 1000 {
		t.Fatal(quota, err)
	}
	firstName := "Test"
	profile, err := users.NewRepository().UpdateUserProfile(ctx, pool, memberID, users.UpdateProfileInput{FirstName: &firstName})
	if err != nil || profile.StorageQuota != 100<<30 {
		t.Fatal(profile.StorageQuota, err)
	}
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

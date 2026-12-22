package admin

import (
	"fmt"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"golang.org/x/crypto/bcrypt"
	"sharedspace/internal/middleware"
	"sharedspace/internal/ownership"
)

func TestOwnershipExistingDatabase(t *testing.T) {
	for _, scenario := range []string{"accept", "cancel", "decline", "expiry", "deleted", "orphan_expiry", "file", "quota", "conflict", "recipient_deleted", "file_deleted", "race"} {
		t.Run(scenario, func(t *testing.T) {
			ctx, pool := testPool(t)
			seedPreviousVersion(t, ctx, pool)
			hash, err := bcrypt.GenerateFromPassword([]byte("test-password"), bcrypt.MinCost)
			if err != nil {
				t.Fatal(err)
			}
			execSQL(t, ctx, pool, "UPDATE users SET password_hash=$1", string(hash))
			execSQL(t, ctx, pool, "DELETE FROM document_edit_sessions")
			router := chi.NewRouter()
			router.With(middleware.JWTAuth(testTokenParser{})).Post("/admin/transfer", middleware.AppError(ownership.Handler{DB: pool}.Serve))
			send := func(actor string, q ownership.Request, status int) {
				t.Helper()
				adminRequest(t, router, actor, "POST", "/transfer", q, status)
			}
			q := ownership.Request{Action: "create", ID: sharedID, Kind: "directory", Recipient: premiumID, Password: "bad"}
			if scenario == "file" || scenario == "file_deleted" {
				q.Kind = "file"
				q.ID = fileID
			}
			send(memberID, q, 403)
			q.Password = "test-password"
			send(adminID, q, 403)
			send(memberID, q, 204)
			send(memberID, q, 403)
			if _, err := pool.Exec(ctx, "UPDATE files SET filename='changed' WHERE id=$1", fileID); err == nil {
				t.Fatal("unlocked")
			}
			var id string
			if err := pool.QueryRow(ctx, "SELECT id FROM ownership_transfers").Scan(&id); err != nil {
				t.Fatal(err)
			}
			action := ownership.Request{Action: "accept", ID: id}
			send(memberID, action, 409)
			check := func(sql string) {
				t.Helper()
				var ok bool
				if err := pool.QueryRow(ctx, sql).Scan(&ok); err != nil || !ok {
					t.Fatalf("%v %s", err, sql)
				}
			}
			check("SELECT count(*)=2 FROM notifications WHERE kind LIKE 'transfer_%'")
			if scenario == "deleted" || scenario == "file_deleted" || scenario == "orphan_expiry" {
				execSQL(t, ctx, pool, "DELETE FROM users WHERE id=$1", memberID)
			}
			switch scenario {
			case "race":
				results := make(chan int, 2)
				for range 2 {
					go func() {
						r := httptest.NewRequest("POST", "/admin/transfer", strings.NewReader(fmt.Sprintf(`{"action":"accept","id":"%s"}`, id)))
						r.Header.Set("Authorization", "Bearer "+premiumID)
						w := httptest.NewRecorder()
						router.ServeHTTP(w, r)
						results <- w.Code
					}()
				}
				first, second := <-results, <-results
				if !((first == 204 && second == 409) || (first == 409 && second == 204)) {
					t.Fatalf("race: %d %d", first, second)
				}
				check("SELECT storage_used=150 FROM users WHERE id='" + premiumID + "'")
			case "recipient_deleted":
				execSQL(t, ctx, pool, "DELETE FROM users WHERE id=$1", premiumID)
				check("SELECT transfer_id IS NULL AND owner_id='" + memberID + "' FROM files")
			case "quota", "conflict":
				if scenario == "quota" {
					execSQL(t, ctx, pool, "UPDATE users SET role='common',storage_quota=75 WHERE id=$1", premiumID)
				} else {
					execSQL(t, ctx, pool, "INSERT INTO directories(name,parent_id,owner_id) VALUES('Shared test',$1,$2)", foreignRootID, premiumID)
				}
				send(premiumID, action, 409)
				check("SELECT transfer_id IS NOT NULL AND owner_id='" + memberID + "' FROM files")
				action.Action = "cancel"
				send(memberID, action, 204)
			case "expiry", "orphan_expiry":
				execSQL(t, ctx, pool, "UPDATE ownership_transfers SET expires_at=now()")
				send(premiumID, action, 409)
				execSQL(t, ctx, pool, "DELETE FROM ownership_transfers WHERE expires_at<=now()")
				if scenario == "orphan_expiry" {
					check("SELECT count(*)=0 FROM files")
					check("SELECT EXISTS(SELECT FROM file_version_cleanup WHERE object_key='test/original')")
				} else {
					check("SELECT transfer_id IS NULL AND owner_id='" + memberID + "' FROM files")
				}
			case "cancel", "decline":
				action.Action = scenario
				if scenario == "cancel" {
					send(memberID, action, 204)
				} else {
					send(premiumID, action, 204)
				}
				check("SELECT transfer_id IS NULL AND owner_id='" + memberID + "' FROM files")
				check("SELECT count(*)=1 FROM share_links")
			default:
				send(premiumID, action, 204)
				send(premiumID, action, 409)
				check("SELECT owner_id='" + premiumID + "' AND transfer_id IS NULL AND object_key='test/original' FROM files")
				check("SELECT count(*)=0 FROM share_links")
				check("SELECT storage_used=150 FROM users WHERE id='" + premiumID + "'")
				if scenario != "file" && scenario != "file_deleted" {
					check("SELECT count(*)=0 FROM shared_directories")
					check("SELECT parent_id='" + foreignRootID + "' FROM directories WHERE id='" + sharedID + "'")
				}
			}
			check("SELECT count(*)=0 FROM ownership_transfers")
			if scenario == "accept" {
				for _, file := range []string{"033_ownership.down", "032_admin_premium.down", "032_admin_premium.up", "033_ownership.up"} {
					data, err := os.ReadFile("../database/migrations/" + file + ".sql")
					if err != nil {
						t.Fatal(err)
					}
					execSQL(t, ctx, pool, string(data))
				}
				check("SELECT owner_id='" + premiumID + "' FROM files")
			}
			check("SELECT count(*)=0 FROM notifications WHERE kind LIKE 'transfer_%'")
		})
	}
}

package search

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"sharedspace/internal/access"
	"sharedspace/internal/auth"
	"sharedspace/internal/listquery"
	"sharedspace/internal/middleware"
)

func TestPatternAndPrefixes(t *testing.T) {
	for _, tc := range []struct {
		q, want string
		wild    bool
	}{
		{"report", "%report%", true}, {"*.gif", "%.gif", true}, {"photo?.png", "photo_.png", true},
		{"100%_name", "%100\\%\\_name%", true}, {`my\?.gif`, "%my?.gif%", true}, {`a\b`, "%a\\\\b%", true},
		{"*.gif", "%*.gif%", false}, {"Отчёт*", "Отчёт%", true},
	} {
		t.Run(tc.q, func(t *testing.T) {
			if got := Pattern(tc.q, tc.wild); got != tc.want {
				t.Fatalf("pattern %q want %q", got, tc.want)
			}
		})
	}
	for _, tc := range []struct{ raw, kind, text string }{{" /F *.gif ", "files", "*.gif"}, {"/d архив", "directories", "архив"}, {"/u alice", "users", "alice"}, {"/folder", "all", "/folder"}, {"report", "all", "report"}} {
		q, k, err := ParseQuery(tc.raw, "")
		if err != nil || q != tc.text || k != tc.kind {
			t.Fatalf("parse %q: %q %q %v", tc.raw, q, k, err)
		}
	}
	for _, q := range []string{"/f", "a", strings.Repeat("я", 129), "ab\x00c"} {
		if _, _, err := ParseQuery(q, ""); err == nil {
			t.Fatalf("accepted %q", q)
		}
	}
	if _, _, err := ParseQuery("/u alice", "files"); err == nil {
		t.Fatal("conflicting category accepted")
	}
}

type fakeFinder struct {
	calls []string
	err   error
	items []Item
}

func (f *fakeFinder) Find(_ context.Context, _ string, kind, _ string, _ *listquery.Cursor, _ int) ([]Item, error) {
	f.calls = append(f.calls, kind)
	return f.items, f.err
}
func TestServiceCategoriesAndCursor(t *testing.T) {
	f := &fakeFinder{items: []Item{{ID: uuid.NewString(), Key: "a"}, {ID: uuid.NewString(), Key: "b"}}}
	s := NewService(f)
	r, err := s.Search(context.Background(), "user", Params{Query: "/f file", Limit: 1})
	if err != nil || len(r.Files.Items) != 1 || r.Files.NextCursor == "" || len(f.calls) != 1 || f.calls[0] != "files" {
		t.Fatalf("response %+v calls %v err %v", r, f.calls, err)
	}
	if _, err = s.Search(context.Background(), "user", Params{Query: "other", Type: "files", FilesCursor: r.Files.NextCursor}); err == nil {
		t.Fatal("cross-query cursor accepted")
	}
	if _, err = s.Search(context.Background(), "other-user", Params{Query: "file", Type: "files", FilesCursor: r.Files.NextCursor}); err == nil {
		t.Fatal("cross-user cursor accepted")
	}
	f.err = errors.New("database failure")
	if _, err = s.Search(context.Background(), "user", Params{Query: "file"}); err == nil {
		t.Fatal("database failure ignored")
	}
}
func TestHandlerValidationAndResponse(t *testing.T) {
	handler := NewHandler(NewService(&fakeFinder{}))
	for _, tc := range []struct {
		query  string
		auth   bool
		status int
	}{{"q=report", false, 401}, {"q=report&limit=0", true, 400}, {"q=report&limit=51", true, 400}, {"q=%2Ff", true, 400}, {"q=report&type=bad", true, 400}, {"q=report", true, 200}} {
		t.Run(tc.query+fmt.Sprint(tc.status), func(t *testing.T) {
			req := httptest.NewRequest("GET", "/api/v1/search?"+tc.query, nil)
			if tc.auth {
				req = req.WithContext(auth.SetClaims(req.Context(), &auth.Claims{UserID: uuid.NewString()}))
			}
			w := httptest.NewRecorder()
			middleware.AppError(handler.Search).ServeHTTP(w, req)
			if w.Code != tc.status {
				t.Fatalf("status %d: %s", w.Code, w.Body.String())
			}
			if tc.status == 200 && !strings.Contains(w.Body.String(), `"items":[]`) {
				t.Fatalf("non-array page: %s", w.Body.String())
			}
		})
	}
}

// A broad mask must not leave the database running after the request ends.
type contextFinder struct{ t *testing.T }

func (f contextFinder) Find(ctx context.Context, _ string, _ string, _ string, _ *listquery.Cursor, _ int) ([]Item, error) {
	deadline, ok := ctx.Deadline()
	if !ok || time.Until(deadline) > 5*time.Second {
		f.t.Fatal("search has no bounded deadline")
	}
	return nil, ctx.Err()
}
func TestSearchPropagatesCancellation(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	_, err := NewService(contextFinder{t}).Search(ctx, "user", Params{Query: "**"})
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("request cancellation lost: %v", err)
	}
}

func TestPrefixSeparators(t *testing.T) {
	for _, separator := range []string{" ", "\t", "\u00a0"} {
		for prefix, kind := range map[string]string{"/f": "files", "/d": "directories", "/u": "users"} {
			text, got, err := ParseQuery(prefix+separator+"report", "")
			if err != nil || text != "report" || got != kind {
				t.Fatalf("%q: %q %q %v", separator, text, got, err)
			}
		}
	}
}

type permissionsFake struct{ calls int }

func (f *permissionsFake) GetPermissions(context.Context, string, string) (*access.Permissions, error) {
	f.calls++
	return &access.Permissions{View: true, Download: true}, nil
}
func TestSearchPermissionMetadataIsCachedByFolder(t *testing.T) {
	finder := &fakeFinder{items: []Item{{ID: uuid.NewString(), ParentID: "parent"}, {ID: uuid.NewString(), ParentID: "parent"}}}
	resolver := &permissionsFake{}
	result, err := NewService(finder, resolver).Search(context.Background(), "user", Params{Query: "/f report"})
	if err != nil || resolver.calls != 1 || result.Files.Items[0].Permissions == nil || result.Files.Items[0].Permissions.Rename {
		t.Fatal(result, err, resolver.calls)
	}
}

func TestPeopleRejectPreviousAlphabeticalCursor(t *testing.T) {
	finder := &fakeFinder{}
	oldScope := fmt.Sprintf("search:%x", sha256.Sum256([]byte("user|va|users")))
	_, err := NewService(finder).Search(context.Background(), "user", Params{Query: "/u va", UsersCursor: listquery.Encode(oldScope, "rrinna", uuid.NewString())})
	if err == nil || len(finder.calls) != 0 {
		t.Fatal("previous ordering cursor was silently reused")
	}
}

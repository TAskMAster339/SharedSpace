package dirs

import (
	"github.com/google/uuid"
	"net/http/httptest"
	"sharedspace/internal/listquery"
	"testing"
)

func TestSortedCursorValidation(t *testing.T) {
	parent := uuid.NewString()
	p := ContentsPaginationParams{SortBy: "size", Order: "desc"}
	scope := "directory:" + parent + ":files:size:desc"
	tail, args, _, err := sortedSQL(parent, "files", p, listquery.Encode(scope, "15", uuid.NewString()))
	if err != nil || len(args) != 3 || tail != " AND (size,id)<($2,$3::uuid) ORDER BY size desc,id desc" {
		t.Fatalf("%q %v %v", tail, args, err)
	}
	for _, c := range []string{listquery.Encode(scope, "-1", uuid.NewString()), listquery.Encode(scope, "no-size", uuid.NewString()), listquery.Encode("other", "15", uuid.NewString())} {
		if _, _, _, err := sortedSQL(parent, "files", p, c); err == nil {
			t.Fatal("invalid cursor accepted")
		}
	}
}
func TestParseSortRejectsSQLAndKeepsDefault(t *testing.T) {
	for _, query := range []string{"sort_by=DROP%20TABLE", "sort_by=name&order=sideways", "order=desc", "sort_by=size&files_limit=100000"} {
		if _, err := parsePaginationParams(httptest.NewRequest("GET", "/?"+query, nil)); err == nil {
			t.Fatalf("accepted %s", query)
		}
	}
	p, err := parsePaginationParams(httptest.NewRequest("GET", "/?files_limit=20&files_cursor=old%7Ccursor", nil))
	if err != nil || p.SortBy != "" || p.FilesCursor != "old|cursor" {
		t.Fatal(p, err)
	}
}

package sharelinks

import (
	"github.com/google/uuid"
	"sharedspace/internal/listquery"
	"testing"
)

func TestPublicSortValidationAndScope(t *testing.T) {
	id := uuid.NewString()
	for _, p := range []ResolveDirectoryParams{{SortBy: "drop table files"}, {SortBy: "name", Order: "invalid"}, {Order: "desc"}, {SortBy: "size", FilesLimit: 101}, {SortBy: "name", FilesLimit: -1}} {
		if _, _, _, _, _, err := publicSort(id, "token", "files", p); err == nil {
			t.Fatalf("accepted %+v", p)
		}
	}
	p := ResolveDirectoryParams{SortBy: "size", Order: "desc", FilesLimit: 1}
	_, _, _, scope, _, err := publicSort(id, "token", "files", p)
	if err != nil {
		t.Fatal(err)
	}
	p.FilesCursor = listquery.Encode(scope, "3", uuid.NewString())
	if _, _, _, _, _, err := publicSort(id, "another-token", "files", p); err == nil {
		t.Fatal("cross-link cursor")
	}
	for _, value := range []string{"-1", "not-a-size"} {
		p.FilesCursor = listquery.Encode(scope, value, uuid.NewString())
		if _, _, _, _, _, err := publicSort(id, "token", "files", p); err == nil {
			t.Fatal("invalid size cursor")
		}
	}
	p = ResolveDirectoryParams{SortBy: "updated_at"}
	_, _, _, scope, _, _ = publicSort(id, "token", "files", p)
	p.FilesCursor = listquery.Encode(scope, "not-a-date", uuid.NewString())
	if _, _, _, _, _, err := publicSort(id, "token", "files", p); err == nil {
		t.Fatal("invalid date cursor")
	}
}

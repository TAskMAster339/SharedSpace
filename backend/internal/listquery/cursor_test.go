package listquery

import (
	"github.com/google/uuid"
	"strings"
	"testing"
)

func TestCursorIsBoundedAndBoundToQuery(t *testing.T) {
	id := uuid.NewString()
	raw := Encode("scope", "Фото🎈", id)
	c, err := Decode(raw, "scope")
	if err != nil || c.Value != "Фото🎈" || c.ID != id {
		t.Fatal(c, err)
	}
	for _, entry := range []struct{ raw, scope string }{{raw, "different"}, {"!", "scope"}, {strings.Repeat("a", 5000), "scope"}, {Encode("scope", "x", "not-an-id"), "scope"}} {
		if _, err := Decode(entry.raw, entry.scope); err == nil {
			t.Fatal("invalid cursor accepted")
		}
	}
}

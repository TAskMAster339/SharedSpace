// Package listquery contains bounded, query-bound cursors shared by list APIs.
package listquery

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"

	"github.com/google/uuid"
)

type Cursor struct {
	Scope string `json:"s"`
	Value string `json:"v"`
	ID    string `json:"id"`
}

func Encode(scope, value, id string) string {
	data, _ := json.Marshal(Cursor{scope, value, id})
	return base64.RawURLEncoding.EncodeToString(data)
}
func Decode(raw, scope string) (Cursor, error) {
	var c Cursor
	if len(raw) > 4096 {
		return c, errors.New("cursor too long")
	}
	b, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		return c, errors.New("invalid cursor")
	}
	if err = json.Unmarshal(b, &c); err != nil || c.Scope != scope || len(c.Value) > 2048 {
		return c, errors.New("cursor does not match query")
	}
	if _, err = uuid.Parse(c.ID); err != nil || strings.TrimSpace(c.ID) == "" {
		return c, errors.New("invalid cursor id")
	}
	return c, nil
}

package search

import (
	"context"
	"crypto/sha256"
	"fmt"
	"time"

	"sharedspace/internal/apperror"
	"sharedspace/internal/listquery"
)

type Finder interface {
	Find(context.Context, string, string, string, *listquery.Cursor, int) ([]Item, error)
}
type Service struct{ repo Finder }

func NewService(repo Finder) *Service { return &Service{repo: repo} }
func (s *Service) Search(ctx context.Context, userID string, p Params) (Response, error) {
	q, kind, err := ParseQuery(p.Query, p.Type)
	if err != nil {
		return Response{}, err
	}
	if p.Limit == 0 {
		p.Limit = 20
	}
	if p.Limit < 1 || p.Limit > 50 {
		return Response{}, apperror.Validation("limit должен быть от 1 до 50")
	}
	result := Response{Query: q, Type: kind, Files: Page{Items: []Item{}}, Directories: Page{Items: []Item{}}, Users: Page{Items: []Item{}}}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	for _, entry := range []struct {
		kind, raw string
		page      *Page
	}{{"files", p.FilesCursor, &result.Files}, {"directories", p.DirectoriesCursor, &result.Directories}, {"users", p.UsersCursor, &result.Users}} {
		if kind != "all" && kind != entry.kind {
			continue
		}
		scope := fmt.Sprintf("search:%x", sha256.Sum256([]byte(userID+"|"+q+"|"+entry.kind)))
		var cursor *listquery.Cursor
		if entry.raw != "" {
			c, e := listquery.Decode(entry.raw, scope)
			if e != nil {
				return Response{}, apperror.Validation("некорректный курсор поиска")
			}
			cursor = &c
		}
		items, e := s.repo.Find(ctx, userID, entry.kind, Pattern(q, entry.kind != "users"), cursor, p.Limit)
		if e != nil {
			return Response{}, apperror.WrapInternal("поиск", e)
		}
		if len(items) > p.Limit {
			items = items[:p.Limit]
			last := items[len(items)-1]
			entry.page.NextCursor = listquery.Encode(scope, last.Key, last.ID)
		}
		if items != nil {
			entry.page.Items = items
		}
	}
	return result, nil
}

package search

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"

	"sharedspace/internal/apperror"
	"sharedspace/internal/auth"
)

type Searcher interface {
	Search(context.Context, string, Params) (Response, error)
}
type Handler struct{ service Searcher }

func NewHandler(service Searcher) *Handler { return &Handler{service: service} }

// Search finds accessible files/directories and users.
// @Summary Search files, directories and users
// @Tags search
// @Security BearerAuth
// @Produce json
// @Param q query string true "Text or /f, /d, /u prefix; files/directories support * and ?"
// @Param type query string false "all, files, directories, users" default(all)
// @Param limit query int false "Results per category (1–50)" default(20)
// @Param files_cursor query string false "Files cursor"
// @Param directories_cursor query string false "Directories cursor"
// @Param users_cursor query string false "Users cursor"
// @Success 200 {object} Response
// @Failure 400 {object} apperror.Response
// @Failure 401 {object} apperror.Response
// @Failure 403 {object} apperror.Response
// @Router /api/v1/search [get]
func (h *Handler) Search(w http.ResponseWriter, r *http.Request) error {
	claims, ok := auth.ClaimsFromCtx(r.Context())
	if !ok {
		return apperror.Unauthorized("не авторизован")
	}
	q := r.URL.Query()
	p := Params{Query: q.Get("q"), Type: q.Get("type"), FilesCursor: q.Get("files_cursor"), DirectoriesCursor: q.Get("directories_cursor"), UsersCursor: q.Get("users_cursor")}
	if v := q.Get("limit"); v != "" {
		n, e := strconv.Atoi(v)
		if e != nil || n < 1 || n > 50 {
			return apperror.Validation("limit должен быть от 1 до 50")
		}
		p.Limit = n
	}
	result, err := h.service.Search(r.Context(), claims.UserID, p)
	if err != nil {
		return err
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	return json.NewEncoder(w).Encode(result)
}

package dashboard

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"sharedspace/internal/apperror"
	"sharedspace/internal/auth"
)

type Layout struct {
	Left   []string `json:"left"`
	Right  []string `json:"right"`
	Hidden []string `json:"hidden"`
}
type Pin struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Shared bool   `json:"shared"`
}

func (l Layout) valid() bool {
	if l.Left == nil || l.Right == nil || l.Hidden == nil {
		return false
	}
	allowed := map[string]bool{"music": true, "pins": true, "memories": true, "videos": true, "sessions": true, "recent": true, "activity": true, "roulette": true, "storage": true}
	seen := map[string]bool{}
	for _, column := range [][]string{l.Left, l.Right} {
		for _, id := range column {
			if !allowed[id] || seen[id] {
				return false
			}
			seen[id] = true
		}
	}
	if len(seen) != len(allowed) {
		return false
	}
	for _, id := range l.Hidden {
		if !seen[id] {
			return false
		}
		delete(seen, id)
	}
	return true
}

// @Summary Сохранить расположение виджетов
// @Tags dashboard
// @Security BearerAuth
// @Accept json
// @Param layout body Layout true "Колонки и скрытые виджеты"
// @Success 204
// @Failure 400 {object} apperror.Response
// @Router /api/v1/dashboard/layout [put]
func (h Handler) SaveLayout(w http.ResponseWriter, r *http.Request) error {
	c, ok := auth.ClaimsFromCtx(r.Context())
	if !ok {
		return apperror.Forbidden("Требуется вход")
	}
	var layout Layout
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&layout) != nil || !layout.valid() {
		return apperror.Validation("Проверьте список виджетов")
	}
	_, err := h.DB.Exec(r.Context(), `INSERT INTO dashboard_layouts(account,layout) VALUES($1,$2) ON CONFLICT(account) DO UPDATE SET layout=excluded.layout`, c.UserID, layout)
	if err != nil {
		return apperror.WrapInternal("Сохранение настроек дашборда", err)
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (h Handler) pins(ctx context.Context, uid string) ([]Pin, error) {
	rows, err := h.DB.Query(ctx, visible+` SELECT d.id,d.name,EXISTS(SELECT FROM shared WHERE id=d.id) FROM dashboard_pins p JOIN accessible d ON d.id=p.directory WHERE p.account=$1 ORDER BY p.pinned_at DESC,d.id`, uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	pins := []Pin{}
	for rows.Next() {
		var p Pin
		if err := rows.Scan(&p.ID, &p.Name, &p.Shared); err != nil {
			return nil, err
		}
		pins = append(pins, p)
	}
	return pins, rows.Err()
}

// @Summary Закреплённые папки
// @Tags dashboard
// @Security BearerAuth
// @Success 200 {array} Pin
// @Router /api/v1/dashboard/pins [get]
func (h Handler) Pins(w http.ResponseWriter, r *http.Request) error {
	c, ok := auth.ClaimsFromCtx(r.Context())
	if !ok {
		return apperror.Forbidden("Требуется вход")
	}
	pins, err := h.pins(r.Context(), c.UserID)
	if err != nil {
		return apperror.WrapInternal("Чтение закреплений", err)
	}
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Content-Type", "application/json")
	return json.NewEncoder(w).Encode(pins)
}

// @Summary Закрепить или открепить папку
// @Tags dashboard
// @Security BearerAuth
// @Param id path string true "UUID папки"
// @Success 204
// @Failure 404 {object} apperror.Response
// @Router /api/v1/dashboard/pins/{id} [put]
// @Router /api/v1/dashboard/pins/{id} [delete]
func (h Handler) ChangePin(w http.ResponseWriter, r *http.Request) error {
	c, ok := auth.ClaimsFromCtx(r.Context())
	if !ok {
		return apperror.Forbidden("Требуется вход")
	}
	id := chi.URLParam(r, "id")
	if uuid.Validate(id) != nil {
		return apperror.Validation("Неверный идентификатор папки")
	}
	var err error
	if r.Method == http.MethodDelete {
		_, err = h.DB.Exec(r.Context(), "DELETE FROM dashboard_pins WHERE account=$1 AND directory=$2", c.UserID, id)
	} else {
		var exists bool
		err = h.DB.QueryRow(r.Context(), visible+`, inserted AS (INSERT INTO dashboard_pins(account,directory) SELECT $1,id FROM accessible WHERE id=$2 ON CONFLICT DO NOTHING) SELECT EXISTS(SELECT FROM accessible WHERE id=$2)`, c.UserID, id).Scan(&exists)
		if err == nil && !exists {
			return apperror.NotFound("Папка недоступна")
		}
	}
	if err != nil {
		return apperror.WrapInternal("Изменение закрепления", err)
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (h Handler) memories(ctx context.Context, uid, zone string, now time.Time) ([]FileMemory, error) {
	rows, err := h.DB.Query(ctx, visible+` SELECT f.id,f.filename,f.mime_type,f.created_at FROM files f JOIN accessible d ON d.id=f.directory_id WHERE f.owner_id=$1 AND f.deleted_at IS NULL
 AND to_char(f.created_at AT TIME ZONE $2,'MM-DD')=to_char($3::timestamptz AT TIME ZONE $2,'MM-DD')
 AND f.created_at < date_trunc('year',$3::timestamptz,$2)
 ORDER BY f.created_at DESC,f.id LIMIT 6`, uid, zone, now)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []FileMemory{}
	for rows.Next() {
		var f FileMemory
		if err := rows.Scan(&f.ID, &f.Name, &f.Mime, &f.Created); err != nil {
			return nil, err
		}
		items = append(items, f)
	}
	return items, rows.Err()
}

type FileMemory struct {
	ID      string    `json:"id"`
	Name    string    `json:"name"`
	Mime    string    `json:"mime"`
	Created time.Time `json:"created"`
}

package ownership

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
	"sharedspace/internal/apperror"
	"sharedspace/internal/auth"
	"sharedspace/internal/database"
)

type Handler struct{ DB *pgxpool.Pool }
type Request struct {
	Action    string `json:"action" enums:"create,accept,decline,cancel"`
	ID        string `json:"id"`
	Kind      string `json:"kind,omitempty" enums:"file,directory"`
	Recipient string `json:"recipient,omitempty"`
	Password  string `json:"password,omitempty"`
}

// @Summary Передача владения файлом или папкой
// @Tags ownership
// @Security BearerAuth
// @Accept json
// @Param request body Request true "При создании id объекта, иначе id передачи"
// @Success 204 "Готово"
// @Failure 400 "Неверные параметры"
// @Failure 403 "Неверный пароль или нет доступа"
// @Failure 409 "Передача недоступна"
// @Router /api/v1/ownership-transfers [post]
func (h Handler) Serve(w http.ResponseWriter, r *http.Request) error {
	var q Request
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&q) != nil || uuid.Validate(q.ID) != nil {
		return apperror.Validation("Проверьте параметры передачи")
	}
	c, _ := auth.ClaimsFromCtx(r.Context())
	if err := h.change(r.Context(), c.UserID, q); err != nil {
		var pg *pgconn.PgError
		if errors.As(err, &pg) && pg.Code == "23505" {
			return apperror.Conflict("Объект уже передаётся или имя занято")
		}
		if errors.Is(err, pgx.ErrNoRows) {
			return apperror.Conflict("Объект или передача недоступны")
		}
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}
func (h Handler) change(ctx context.Context, uid string, q Request) error {
	var hash string
	switch q.Action {
	case "create":
		if (q.Kind != "file" && q.Kind != "directory") || uuid.Validate(q.Recipient) != nil || q.Password == "" {
			return apperror.Validation("Укажите получателя, объект и пароль")
		}
		if err := h.DB.QueryRow(ctx, "SELECT password_hash FROM users WHERE id=$1 AND activated", uid).Scan(&hash); err != nil {
			return err
		}
		if bcrypt.CompareHashAndPassword([]byte(hash), []byte(q.Password)) != nil {
			return apperror.Forbidden("Неверный пароль")
		}
	case "accept", "decline", "cancel":
	default:
		return apperror.Validation("Неизвестное действие")
	}
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err = database.LockDirectoryTopology(ctx, tx); err != nil {
		return err
	}
	if q.Action == "create" {
		err = create(ctx, tx, uid, q, hash)
	} else {
		err = resolve(ctx, tx, uid, q)
	}
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

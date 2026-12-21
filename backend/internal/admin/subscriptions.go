package admin

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"sharedspace/internal/apperror"
	"sharedspace/internal/auth"
	"sharedspace/internal/middleware"
)

type Plans struct {
	MonthlyPrice int32 `json:"monthly_price"`
	StorageGB    int32 `json:"storage_gb"`
	SharedDirs   int32 `json:"shared_dirs_quota"`
	ShareLinks   int32 `json:"share_links_quota"`
}

type PlanChange struct {
	MonthlyPrice *int32 `json:"monthly_price"`
	StorageGB    *int32 `json:"storage_gb"`
	SharedDirs   *int32 `json:"shared_dirs_quota"`
	ShareLinks   *int32 `json:"share_links_quota"`
}

type Subscription struct {
	Role      string              `json:"role"`
	ExpiresAt *time.Time          `json:"expires_at"`
	Used      int64               `json:"used_bytes"`
	Quota     int64               `json:"quota_bytes"`
	History   []SubscriptionEvent `json:"history,omitempty"`
}

type SubscriptionEvent struct {
	Kind    string    `json:"kind"`
	Created time.Time `json:"created_at"`
	Expires time.Time `json:"expires_at"`
}

type SubscriptionChange struct {
	Plan        string `json:"plan"`
	Days        int    `json:"duration_days"`
	Revoke      bool   `json:"revoke"`
	OperationID string `json:"operation_id"`
}

func subscriber(r *http.Request) string {
	c, _ := auth.ClaimsFromCtx(r.Context())
	return c.UserID
}

const planQuery = `SELECT monthly_price,storage_gb,shared_dirs_quota,share_links_quota
 FROM subscription_plans WHERE plan='premium'`

func readPlan(row pgx.Row) (Plans, error) {
	var p Plans
	err := row.Scan(&p.MonthlyPrice, &p.StorageGB, &p.SharedDirs, &p.ShareLinks)
	return p, err
}

// @Summary Получить условия Premium
// @Tags subscriptions
// @Success 200 {object} Plans
// @Router /api/v1/plans [get]
func (h *Handler) Plans(w http.ResponseWriter, r *http.Request) error {
	w.Header().Set("Cache-Control", "no-store")
	p, err := readPlan(h.service.db.QueryRow(r.Context(), planQuery))
	return respond(w, p, err)
}

// @Summary Изменить условия Premium
// @Tags admin
// @Security BearerAuth
// @Param request body PlanChange true "Цена в рублях и лимиты Premium"
// @Success 200 {object} Plans
// @Router /api/v1/admin/plans/premium [patch]
func (h *Handler) price(w http.ResponseWriter, r *http.Request) error {
	var input PlanChange
	if err := decode(w, r, &input); err != nil {
		return err
	}
	if input == (PlanChange{}) {
		return apperror.Validation("укажите хотя бы один параметр тарифа")
	}
	plan, err := h.service.updatePlan(r.Context(), subscriber(r), input)
	return respond(w, plan, err)
}

func (s *Service) updatePlan(ctx context.Context, actor string, input PlanChange) (Plans, error) {
	tx, name, err := s.beginMutation(ctx, actor)
	if err != nil {
		return Plans{}, err
	}
	defer tx.Rollback(ctx)
	before, err := readPlan(tx.QueryRow(ctx, planQuery+" FOR UPDATE"))
	if err != nil {
		return Plans{}, err
	}
	next := before
	if input.MonthlyPrice != nil {
		next.MonthlyPrice = *input.MonthlyPrice
	}
	if input.StorageGB != nil {
		next.StorageGB = *input.StorageGB
	}
	if input.SharedDirs != nil {
		next.SharedDirs = *input.SharedDirs
	}
	if input.ShareLinks != nil {
		next.ShareLinks = *input.ShareLinks
	}
	if next.StorageGB < 5 || next.StorageGB > 8388607 || next.SharedDirs < 5 || next.ShareLinks < 100 {
		return Plans{}, apperror.Validation("объём от 5 до 8 388 607 ГБ, минимум 5 общих папок и 100 ссылок")
	}
	if next == before {
		return before, nil
	}
	_, err = tx.Exec(ctx, `UPDATE subscription_plans SET monthly_price=$1,storage_gb=$2,
 shared_dirs_quota=$3,share_links_quota=$4 WHERE plan='premium'`, next.MonthlyPrice, next.StorageGB, next.SharedDirs, next.ShareLinks)
	if err != nil {
		return Plans{}, err
	}
	if _, err = tx.Exec(ctx, "SELECT pg_notify('inbox',':plan:')"); err != nil {
		return Plans{}, err
	}
	return next, commitAudit(ctx, tx, actor, name, "price", actor, map[string]any{"old_price": before.MonthlyPrice, "monthly_price": next.MonthlyPrice, "previous_plan": before, "plan": next})
}

func (s *Service) subscription(ctx context.Context, id string, history bool) (Subscription, error) {
	var sub Subscription
	err := s.db.QueryRow(ctx, `SELECT u.role,u.storage_used,u.storage_quota,s.expires_at FROM effective_users u LEFT JOIN subscriptions s ON s.user_id=u.id WHERE u.id=$1`, id).Scan(&sub.Role, &sub.Used, &sub.Quota, &sub.ExpiresAt)
	if err != nil {
		return sub, accountError(err)
	}
	if history {
		rows, err := s.db.Query(ctx, `SELECT e.event_type,e.created_at,e.new_expires_at FROM subscription_events e JOIN subscriptions s ON s.id=e.subscription_id WHERE s.user_id=$1 ORDER BY e.created_at DESC`, id)
		if err != nil {
			return sub, err
		}
		sub.History, err = pgx.CollectRows(rows, pgx.RowToStructByPos[SubscriptionEvent])
		if err != nil {
			return sub, err
		}
	}
	return sub, nil
}

// @Summary Моя подписка и доступный объём
// @Tags subscriptions
// @Security BearerAuth
// @Success 200 {object} Subscription
// @Router /api/v1/users/me/subscription [get]
func (h *Handler) MySubscription(w http.ResponseWriter, r *http.Request) error {
	w.Header().Set("Cache-Control", "private, no-store")
	sub, err := h.service.subscription(r.Context(), subscriber(r), false)
	return respond(w, sub, err)
}

// @Summary История подписки
// @Tags admin
// @Security BearerAuth
// @Param userID path string true "ID пользователя"
// @Success 200 {object} Subscription
// @Router /api/v1/admin/users/{userID}/subscription [get]
func (h *Handler) subscriptionHistory(w http.ResponseWriter, r *http.Request) error {
	id, err := parseID(chi.URLParam(r, "userID"))
	if err != nil {
		return err
	}
	sub, err := h.service.subscription(r.Context(), id, true)
	return respond(w, sub, err)
}

// @Summary Выдать, продлить или отозвать Premium
// @Tags admin
// @Security BearerAuth
// @Param userID path string true "ID пользователя"
// @Param request body SubscriptionChange true "Период или revoke, уникальный operation_id для повторов"
// @Success 200 {object} Subscription
// @Failure 403 {object} apperror.Response
// @Failure 409 {object} apperror.Response
// @Router /api/v1/admin/users/{userID}/subscription [post]
func (h *Handler) changeSubscription(w http.ResponseWriter, r *http.Request) error {
	id, err := parseID(chi.URLParam(r, "userID"))
	if err != nil {
		return err
	}
	var input SubscriptionChange
	if err = decode(w, r, &input); err != nil {
		return err
	}
	if input.Plan != "premium" || (input.Revoke && input.Days != 0) || (!input.Revoke && (input.Days < 1 || input.Days > 36500)) {
		return apperror.Validation("укажите premium и срок от 1 до 36500 дней либо отзыв")
	}
	if input.OperationID == "" {
		input.OperationID = uuid.NewString()
	}
	if _, err = parseID(input.OperationID); err != nil {
		return err
	}
	if err = h.service.changeSubscription(r.Context(), subscriber(r), id, input); err != nil {
		return err
	}
	return h.subscriptionHistory(w, r)
}

func (s *Service) changeSubscription(ctx context.Context, actor, id string, input SubscriptionChange) error {
	tx, name, err := s.beginMutation(ctx, actor)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var same bool
	err = tx.QueryRow(ctx, `SELECT s.user_id=$2 AND e.actor_id=$3 AND e.duration_days=$4 AND (e.event_type='revoke')=$5 FROM subscription_events e JOIN subscriptions s ON s.id=e.subscription_id WHERE operation_id=$1`, input.OperationID, id, actor, input.Days, input.Revoke).Scan(&same)
	if err == nil {
		if same {
			return nil
		}
		return apperror.Conflict("идентификатор операции уже использован")
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	var role string
	if err = tx.QueryRow(ctx, "SELECT role FROM users WHERE id=$1 FOR UPDATE", id).Scan(&role); err != nil {
		return accountError(err)
	}
	if role != "common" {
		return apperror.Conflict("подписка доступна только для базовой роли common")
	}
	var previous *time.Time
	var now time.Time
	var stage int
	var sid string
	err = tx.QueryRow(ctx, `SELECT clock_timestamp(),s.expires_at,coalesce(s.notice_stage,0),coalesce(s.id,gen_random_uuid()) FROM (SELECT 1) a LEFT JOIN (SELECT * FROM subscriptions WHERE user_id=$1 FOR UPDATE) s ON true`, id).Scan(&now, &previous, &stage, &sid)
	if err != nil {
		return err
	}
	active := previous != nil && previous.After(now)
	kind := "grant"
	end := now.Add(time.Duration(input.Days) * 24 * time.Hour)
	nextStage := 0
	switch {
	case input.Revoke:
		if !active {
			return apperror.Conflict("нет действующей подписки")
		}
		kind = "revoke"
		nextStage = 3
	case active:
		kind = "extend"
		end = previous.Add(time.Duration(input.Days) * 24 * time.Hour)
	case previous != nil && stage < 3:
		if _, err = tx.Exec(ctx, `INSERT INTO subscription_events(subscription_id,event_type,previous_expires_at,new_expires_at) VALUES($1,'expire',$2,$2)`, sid, previous); err != nil {
			return err
		}
	}
	_, err = tx.Exec(ctx, `INSERT INTO subscriptions(id,user_id,started_at,expires_at,notice_stage) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(user_id) DO UPDATE SET started_at=CASE WHEN $6 THEN subscriptions.started_at ELSE excluded.started_at END,expires_at=excluded.expires_at,updated_at=excluded.started_at,notice_stage=excluded.notice_stage`, sid, id, now, end, nextStage, active)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO subscription_events(operation_id,subscription_id,actor_id,event_type,duration_days,previous_expires_at,new_expires_at) VALUES($1,$2,$3,$4,$5,$6,$7)`, input.OperationID, sid, actor, kind, input.Days, previous, end)
	if err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, "SELECT pg_notify('inbox',$1)", id+":subscription:"); err != nil {
		return err
	}
	return commitAudit(ctx, tx, actor, name, "subscription", id, map[string]any{"kind": kind, "expires_at": end})
}

func (h *Handler) RequireSpace(next http.Handler) http.Handler {
	return middleware.AppError(func(w http.ResponseWriter, r *http.Request) error {
		sub, err := h.service.subscription(r.Context(), subscriber(r), false)
		if err != nil {
			return err
		}
		if sub.Used > sub.Quota && (sub.ExpiresAt != nil || sub.Role == "premium") {
			return apperror.New("превышена квота хранилища, освободите место или продлите Premium", "storage_over_quota", http.StatusConflict)
		}
		next.ServeHTTP(w, r)
		return nil
	})
}

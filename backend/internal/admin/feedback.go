package admin

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/mail"
	"sharedspace/internal/mailer"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"sharedspace/internal/apperror"
	"sharedspace/internal/auth"
)

type feedbackSender interface {
	Send(context.Context, string, string, string, string) error
}

func (h *Handler) SetAppURL(url string)            { h.service.appURL = url }
func (h *Handler) SetMailer(sender feedbackSender) { h.service.mail = sender }

type FeedbackInput struct {
	Name     string `json:"name"`
	Email    string `json:"email"`
	Category string `json:"category"`
	Subject  string `json:"subject"`
	Message  string `json:"message"`
}
type Template struct {
	ID      int64  `json:"id"`
	Title   string `json:"title"`
	Message string `json:"message"`
}
type Reply struct {
	ID      string `json:"id"`
	Message string `json:"message"`
	Resolve bool   `json:"resolve"`
}
type StatusChange struct {
	Status string `json:"status"`
	Open   bool   `json:"open"`
}

func validText(v string, n int) bool {
	return strings.TrimSpace(v) != "" && utf8.RuneCountInString(v) <= n && !strings.ContainsRune(v, 0)
}
func (f *FeedbackInput) valid() bool {
	f.Email = strings.TrimSpace(f.Email)
	f.Name = strings.TrimSpace(f.Name)
	f.Subject = strings.TrimSpace(f.Subject)
	f.Message = strings.TrimSpace(f.Message)
	a, e := mail.ParseAddress(f.Email)
	return e == nil && a.Address == f.Email && accountEmailPattern.MatchString(f.Email) && len(f.Email) <= 254 && (f.Name == "" || validText(f.Name, 100)) && validText(f.Subject, 160) && validText(f.Message, 3000) && slices.Contains([]string{"bug", "idea", "question", "complaint", "thanks", "other"}, f.Category)
}
func (s *Service) sendFeedback(ctx context.Context, id int64, to, topic, body string, reply bool) error {
	if s.mail == nil {
		return apperror.New("SMTP не настроен", "mail_disabled", 503)
	}
	subject, markup, plain := mailer.FeedbackEmail(id, topic, body, s.appURL, reply)
	if err := s.mail.Send(ctx, to, subject, markup, plain); err != nil {
		return apperror.New("Почтовый сервер не подтвердил отправку", "mail_failed", 502)
	}
	return nil
}

// @Summary Оставить обращение
// @Tags feedback
// @Param input body FeedbackInput true "Обращение"
// @Success 200 {object} map[string]int64
// @Failure 429 {object} apperror.Response
// @Router /api/v1/feedback [post]
func (h *Handler) SubmitFeedback(w http.ResponseWriter, r *http.Request) error {
	var f FeedbackInput
	if err := decode(w, r, &f); err != nil {
		return err
	}
	if !f.valid() {
		return apperror.Validation("Проверьте адрес, категорию, тему и текст обращения")
	}
	var user any
	if c, ok := auth.ClaimsFromCtx(r.Context()); ok {
		user = c.UserID
	}
	id, err := h.service.createFeedback(r.Context(), user, f)
	return respond(w, map[string]int64{"id": id}, err)
}
func (s *Service) createFeedback(ctx context.Context, user any, f FeedbackInput) (int64, error) {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(73422,hashtext(lower($1)))", f.Email); err != nil {
		return 0, err
	}
	var id int64
	err = tx.QueryRow(ctx, `INSERT INTO feedback(user_id,name,email,category,subject,message)
 SELECT $1,$2,$3,$4,$5,$6 WHERE (SELECT count(*) FROM feedback WHERE lower(email)=lower($3) AND created_at>now()-interval '1 hour')<3 RETURNING id`, user, f.Name, f.Email, f.Category, f.Subject, f.Message).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, apperror.New("Лимит обращений исчерпан. Попробуйте через час", "rate_limited", 429)
	}
	if err != nil {
		return 0, err
	}
	if err = tx.Commit(ctx); err != nil {
		return 0, err
	}
	if s.sendFeedback(ctx, id, f.Email, f.Subject, fmt.Sprintf("Мы получили обращение №%d. Спасибо за обратную связь! Если вы не отправляли обращение, проигнорируйте это письмо.", id), false) == nil {
		_, _ = s.db.Exec(context.WithoutCancel(ctx), "UPDATE feedback SET receipt_sent=true WHERE id=$1", id)
	}
	return id, nil
}

// @Summary Обращения и шаблоны
// @Tags admin
// @Security BearerAuth
// @Param q query string false "Поиск"
// @Param status query string false "Статус"
// @Param category query string false "Категория"
// @Param page query int false "Страница"
// @Success 200 {object} map[string]interface{}
// @Router /api/v1/admin/feedback [get]
func (h *Handler) inbox(w http.ResponseWriter, r *http.Request) error {
	offset, err := pageOffset(r)
	if err != nil {
		return err
	}
	q := r.URL.Query()
	var data json.RawMessage
	err = h.service.db.QueryRow(r.Context(), `WITH selected AS (
 SELECT f.*,u.username FROM feedback f LEFT JOIN users u ON u.id=f.user_id
 WHERE ($1='' OR status=$1) AND ($2='' OR category=$2)
 AND ($3='' OR strpos(lower(concat_ws(' ',f.id,f.name,f.email,f.subject,f.message,u.username)),lower($3))>0)
 ORDER BY f.id DESC LIMIT 31 OFFSET $4)
 SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(t)||jsonb_build_object('replies',coalesce((SELECT jsonb_agg(r ORDER BY r.created_at) FROM feedback_replies r WHERE r.feedback_id=t.id),'[]')) ORDER BY t.id DESC) FROM (SELECT * FROM selected ORDER BY id DESC LIMIT 30) t),'[]'),
 'has_more',(SELECT count(*)>30 FROM selected),
 'unread',(SELECT count(*) FROM feedback WHERE status='new'),
 'templates',coalesce((SELECT jsonb_agg(p ORDER BY id) FROM feedback_templates p),'[]'))`, q.Get("status"), q.Get("category"), q.Get("q"), offset).Scan(&data)
	return respond(w, data, err)
}
func ticketID(r *http.Request) (int64, error) {
	id, e := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if e != nil || id < 1 {
		return 0, apperror.Validation("Неверный номер обращения")
	}
	return id, nil
}

// @Summary Изменить статус обращения
// @Tags admin
// @Security BearerAuth
// @Param id path int true "Номер"
// @Param input body StatusChange true "Статус"
// @Success 204
// @Router /api/v1/admin/feedback/{id} [patch]
func (h *Handler) changeStatus(w http.ResponseWriter, r *http.Request) error {
	id, err := ticketID(r)
	if err != nil {
		return err
	}
	var input StatusChange
	if err = decode(w, r, &input); err != nil {
		return err
	}
	if (input.Open && input.Status != "read") || !slices.Contains([]string{"new", "read", "working", "waiting", "resolved", "closed", "spam"}, input.Status) {
		return apperror.Validation("Неизвестный статус")
	}
	result, err := h.service.db.Exec(r.Context(), `UPDATE feedback SET
 status=CASE WHEN $3 AND status!='new' THEN status ELSE $2 END,
 read_at=coalesce(read_at,now()),
 resolved_at=CASE WHEN $3 THEN resolved_at WHEN $2='resolved' THEN coalesce(resolved_at,now()) END WHERE id=$1`, id, input.Status, input.Open)
	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return apperror.NotFound("Обращение не найдено")
	}
	w.WriteHeader(204)
	return nil
}

// @Summary Сохранить шаблон ответа
// @Tags admin
// @Security BearerAuth
// @Param input body Template true "Шаблон"
// @Success 204
// @Router /api/v1/admin/feedback/templates [post]
func (h *Handler) saveTemplate(w http.ResponseWriter, r *http.Request) error {
	var t Template
	if err := decode(w, r, &t); err != nil {
		return err
	}
	if !validText(t.Title, 100) || !validText(t.Message, 3000) {
		return apperror.Validation("Проверьте название и текст шаблона")
	}
	if t.ID == 0 {
		if _, err := h.service.db.Exec(r.Context(), "INSERT INTO feedback_templates(title,message) VALUES($1,$2)", t.Title, t.Message); err != nil {
			return err
		}
	} else {
		result, err := h.service.db.Exec(r.Context(), "UPDATE feedback_templates SET title=$2,message=$3 WHERE id=$1", t.ID, t.Title, t.Message)
		if err != nil {
			return err
		}
		if result.RowsAffected() == 0 {
			return apperror.NotFound("Шаблон не найден")
		}
	}
	w.WriteHeader(204)
	return nil
}

// @Summary Отправить ответ по почте
// @Tags admin
// @Security BearerAuth
// @Param id path int true "Номер"
// @Param input body Reply true "Ответ с UUID попытки"
// @Success 204
// @Router /api/v1/admin/feedback/{id}/replies [post]
func (h *Handler) reply(w http.ResponseWriter, r *http.Request) error {
	id, err := ticketID(r)
	if err != nil {
		return err
	}
	var input Reply
	if err = decode(w, r, &input); err != nil {
		return err
	}
	if uuid.Validate(input.ID) != nil || !validText(input.Message, 3000) {
		return apperror.Validation("Проверьте ответ и идентификатор отправки")
	}
	actor, _ := auth.ClaimsFromCtx(r.Context())
	if err = h.service.replyToFeedback(r.Context(), actor.UserID, id, input); err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}
func (s *Service) replyToFeedback(ctx context.Context, actor string, id int64, input Reply) error {
	var email, topic string
	err := s.db.QueryRow(ctx, `INSERT INTO feedback_replies(id,feedback_id,actor_id,author,message)
 SELECT $1,f.id,u.id,u.username,$4 FROM feedback f JOIN users u ON u.id=$3 WHERE f.id=$2
 ON CONFLICT DO NOTHING RETURNING (SELECT email FROM feedback WHERE id=$2),(SELECT subject FROM feedback WHERE id=$2)`, input.ID, id, actor, input.Message).Scan(&email, &topic)
	if errors.Is(err, pgx.ErrNoRows) {
		return apperror.Conflict("Обращение не найдено или ответ уже зарегистрирован. Обновите список")
	}
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), time.Minute)
	defer cancel()
	sendErr := s.sendFeedback(ctx, id, email, topic, input.Message, true)
	delivery := "sent"
	if sendErr != nil {
		delivery = "failed"
	}
	_, err = s.db.Exec(ctx, `WITH saved AS (UPDATE feedback_replies SET delivery=$2 WHERE id=$1 RETURNING feedback_id)
 UPDATE feedback SET status='resolved',resolved_at=now() WHERE id IN (SELECT feedback_id FROM saved) AND $3`, input.ID, delivery, input.Resolve && sendErr == nil)
	if err != nil {
		return apperror.WrapInternal("Не удалось подтвердить результат отправки", err)
	}
	return sendErr
}

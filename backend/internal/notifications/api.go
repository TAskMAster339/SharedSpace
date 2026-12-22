package notifications

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"sharedspace/internal/access"
	"sharedspace/internal/auth"
	"sharedspace/internal/dashboard"
	"sharedspace/internal/mailer"
	"sharedspace/internal/media"
	"sharedspace/internal/middleware"
	"sharedspace/internal/ownership"
)

type Service struct {
	db      *pgxpool.Pool
	auth    auth.AuthService
	access  *access.Checker
	mail    mailer.Mailer
	origin  string
	mu      sync.Mutex
	clients map[string]map[chan string]bool
}

func New(ctx context.Context, db *pgxpool.Pool, a auth.AuthService, c *access.Checker, m mailer.Mailer, origin string) *Service {
	s := &Service{db: db, auth: a, access: c, mail: m, origin: strings.TrimRight(origin, "/"), clients: make(map[string]map[chan string]bool)}
	go s.listen(ctx)
	go s.worker(ctx)
	return s
}

func (s *Service) Mount(r chi.Router) {
	dash := dashboard.Handler{DB: s.db}
	private := r.With(middleware.JWTAuth(s.auth), middleware.RequireActivated)
	private.Post("/ownership-transfers", middleware.AppError(ownership.Handler{DB: s.db}.Serve))
	private.Get("/dashboard", middleware.AppError(dash.Get))
	private.Put("/dashboard/layout", middleware.AppError(dash.SaveLayout))
	private.Get("/dashboard/pins", middleware.AppError(dash.Pins))
	private.Put("/dashboard/pins/{id}", middleware.AppError(dash.ChangePin))
	private.Delete("/dashboard/pins/{id}", middleware.AppError(dash.ChangePin))
	private.Get("/files/random", middleware.AppError(dash.Random))
	r.With(middleware.JWTAuth(s.auth), middleware.RequireActivated).Post("/media", middleware.AppError(media.Handler{DB: s.db}.Serve))
	r.Get("/notifications/stream", s.stream)
	r.Group(func(r chi.Router) {
		r.Use(middleware.JWTAuth(s.auth))
		r.Get("/notifications", s.list)
		r.Post("/notifications/read", s.read)
		r.Get("/notifications/settings", s.settings)
		r.Put("/notifications/settings", s.save)
	})
}

type Settings struct {
	App    map[string]bool `json:"app"`
	Email  map[string]bool `json:"email"`
	Toasts bool            `json:"toasts"`
}

var titles = map[string]string{"session": "Приглашение в совместный сеанс", "invite": "Приглашение в общую папку", "accepted": "Приглашение принято", "declined": "Приглашение отклонено", "removed": "Доступ отозван", "role": "Роль изменена", "login": "Вход в аккаунт", "edit": "Документ изменён", "rename": "Файл переименован", "delete": "Файл удалён"}

func defaults() Settings {
	p := Settings{map[string]bool{}, map[string]bool{}, true}
	for k := range titles {
		p.App[k] = k != "login"
		p.Email[k] = k != "session" && k != "edit" && k != "rename" && k != "declined"
	}
	return p
}
func (s *Service) preferences(ctx context.Context, uid string) (Settings, error) {
	p := defaults()
	var raw []byte
	err := s.db.QueryRow(ctx, "SELECT preferences FROM notification_settings WHERE user_id=$1", uid).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, nil
	}
	if err != nil {
		return p, err
	}
	return p, json.Unmarshal(raw, &p)
}
func user(r *http.Request) string { c, _ := auth.ClaimsFromCtx(r.Context()); return c.UserID }
func respond(w http.ResponseWriter, data any, err error) {
	if err != nil {
		http.Error(w, "Не удалось обновить уведомления", 500)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(data)
}

// @Summary Настройки уведомлений
// @Tags notifications
// @Security BearerAuth
// @Success 200 {object} Settings
// @Router /api/v1/notifications/settings [get]
func (s *Service) settings(w http.ResponseWriter, r *http.Request) {
	p, err := s.preferences(r.Context(), user(r))
	respond(w, p, err)
}

// @Summary Сохранить настройки уведомлений
// @Tags notifications
// @Security BearerAuth
// @Param settings body Settings true "Каналы"
// @Success 200 {object} Settings
// @Router /api/v1/notifications/settings [put]
func (s *Service) save(w http.ResponseWriter, r *http.Request) {
	var p Settings
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&p) != nil || p.App == nil || p.Email == nil {
		http.Error(w, "invalid settings", 400)
		return
	}
	_, appSession := p.App["session"]
	_, mailSession := p.Email["session"]
	if !appSession && !mailSession && len(p.App) == len(titles)-1 && len(p.Email) == len(titles)-1 {
		current, e := s.preferences(r.Context(), user(r))
		if e != nil {
			respond(w, nil, e)
			return
		}
		p.App["session"] = current.App["session"]
		p.Email["session"] = current.Email["session"]
	}
	if len(p.App) != len(titles) || len(p.Email) != len(titles) {
		http.Error(w, "invalid settings", 400)
		return
	}
	for k := range titles {
		_, a := p.App[k]
		_, e := p.Email[k]
		if !a || !e {
			http.Error(w, "invalid channel", 400)
			return
		}
	}
	_, err := s.db.Exec(r.Context(), `WITH saved AS (INSERT INTO notification_settings VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET preferences=excluded.preferences RETURNING user_id)
 SELECT pg_notify('inbox',user_id::text||':settings:') FROM saved`, user(r), p)
	respond(w, p, err)
}

type ReadRequest struct {
	ID      int64 `json:"id"`
	Through int64 `json:"through"`
}

// @Summary Отметить одно уведомление или все до указанного номера
// @Tags notifications
// @Security BearerAuth
// @Param request body ReadRequest true "id или through"
// @Success 204
// @Router /api/v1/notifications/read [post]
func (s *Service) read(w http.ResponseWriter, r *http.Request) {
	var b ReadRequest
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 256)).Decode(&b) != nil || !((b.ID > 0 && b.Through == 0) || (b.Through > 0 && b.ID == 0)) {
		http.Error(w, "invalid id", 400)
		return
	}
	_, err := s.db.Exec(r.Context(), `WITH marked AS (UPDATE notifications SET seen=true WHERE recipient=$1 AND visible AND NOT seen AND (id=$2 OR id<=$3) RETURNING recipient)
 SELECT pg_notify('inbox',recipient::text||':read:') FROM marked LIMIT 1`, user(r), b.ID, b.Through)
	if err != nil {
		respond(w, nil, err)
		return
	}
	w.WriteHeader(204)
}

type Transfer struct {
	ID      string    `json:"id"`
	Size    int64     `json:"size"`
	Count   int       `json:"count"`
	Expires time.Time `json:"expires"`
}
type Item struct {
	Transfer   *Transfer `json:"transfer,omitempty"`
	ID         int64     `json:"id"`
	Kind       string    `json:"kind"`
	Title      string    `json:"title"`
	Detail     string    `json:"detail"`
	Path       string    `json:"path"`
	Invitation string    `json:"invitation,omitempty"`
	Seen       bool      `json:"seen"`
	Created    time.Time `json:"created"`
	directory  string
}
type Page struct {
	Items  []Item `json:"items"`
	Unread int    `json:"unread"`
	Next   int64  `json:"next"`
	Toasts bool   `json:"toasts"`
}

const selection = `SELECT n.id,n.kind,n.seen,n.created_at,coalesce(u.username,'Участник'),coalesce(i.status,''),coalesce(i.id::text,room.id::text,''),coalesce(d.name,playing.filename||' · '||folder.name,''),coalesce(d.id::text,playing.directory_id::text,''),coalesce(f.filename,''),coalesce(f.directory_id::text,''),coalesce(f.id::text,''),coalesce(m.role,i.role,''), t.id::text, t.label, t.bytes,t.file_count,t.expires_at
 FROM notifications n LEFT JOIN users u ON u.id=n.actor
 LEFT JOIN ownership_transfers t ON t.id=n.target AND t.expires_at>now() AND ((n.kind='transfer_in' AND t.recipient=n.recipient) OR (n.kind='transfer_out' AND t.sender=n.recipient))
 LEFT JOIN directory_invitations i ON n.kind='invite' AND i.id=n.target AND i.invited_user_id=n.recipient
 LEFT JOIN media_rooms room ON n.kind='session' AND room.id=n.target AND room.expires>now() LEFT JOIN files playing ON playing.id=NULLIF(room.state->>'File','')::uuid AND playing.directory_id=room.directory AND playing.deleted_at IS NULL LEFT JOIN directories folder ON folder.id=room.directory AND folder.deleted_at IS NULL LEFT JOIN shared_directories sd ON sd.id=coalesce(i.shared_directory_id,n.target)
 LEFT JOIN shared_directory_members m ON m.shared_directory_id=sd.id AND m.user_id=n.recipient
 LEFT JOIN directories d ON d.id=sd.directory_id AND d.deleted_at IS NULL AND (i.status='pending' OR m.id IS NOT NULL OR sd.owner_id=n.recipient)
 LEFT JOIN files f ON f.id=n.target AND f.owner_id=n.recipient AND (f.deleted_at IS NULL OR n.kind='delete')
 WHERE n.created_at>now()-interval '30 days' AND n.recipient=$1 `

func scan(row pgx.Row) (Item, error) {
	var x Item
	var actor, status, inv, name, dir, file, fid, role string
	var tid, labelName *string
	var size *int64
	var count *int
	var expiry *time.Time
	err := row.Scan(&x.ID, &x.Kind, &x.Seen, &x.Created, &actor, &status, &inv, &name, &dir, &file, &x.directory, &fid, &role, &tid, &labelName, &size, &count, &expiry)
	x.Title = titles[x.Kind]
	x.Detail = "Объект больше недоступен"
	label := map[string]string{"admin": "Администратор", "editor": "Редактор", "viewer": "Читатель"}[role]
	switch x.Kind {
	case "transfer_in", "transfer_out":
		x.Title = "Передача завершена"
		if err == nil && tid != nil {
			x.Transfer = &Transfer{*tid, *size, *count, *expiry}
			x.Title = "Вам передают владение"
			if x.Kind == "transfer_out" {
				x.Title = "Ожидает принятия"
			}
			x.Detail = actor + " · «" + *labelName + "»"
		}
	case "session":
		x.Detail = "Сеанс завершён или недоступен"
		if dir != "" && inv != "" {
			x.directory = dir
			x.Path = "/directories/" + dir + "?session=" + inv
			x.Detail = actor + " приглашает в совместный сеанс · " + name
		}

	case "premium_week", "premium_day", "premium_expired":
		x.Title = map[string]string{"premium_week": "До конца Premium осталось не больше недели", "premium_day": "Premium закончится в течение суток", "premium_expired": "Срок Premium истёк"}[x.Kind]
		x.Detail = "Файлы сохранятся. Если места не хватит, новые загрузки будут недоступны."
		x.Path = "/subscription"
	case "login":
		x.Detail = "Выполнен вход по паролю. Если это были не вы, смените пароль."
		x.Path = "/settings#security"
	case "removed":
		x.Detail = "У вас больше нет доступа к общей папке."
	case "invite":
		if status == "pending" && dir != "" {
			x.Invitation = inv
			x.Path = "/directories"
			x.Detail = actor + " приглашает в «" + name + "» · " + label
		} else {
			x.Detail = map[string]string{"accepted": "Вы приняли приглашение", "declined": "Вы отклонили приглашение", "revoked": "Приглашение отозвано"}[status]
			if x.Detail == "" {
				x.Detail = "Приглашение недоступно"
			}
			if status == "accepted" && dir != "" {
				x.Path = "/directories/" + dir
			}
		}
	case "accepted", "declined", "role":
		if dir != "" {
			x.Path = "/directories/" + dir
			x.Detail = actor + " · " + name
			if x.Kind == "role" {
				x.Detail = name + " · " + label
			}
		}
	default:
		if fid != "" {
			x.Detail = actor + " · " + file
			x.Path = "/files/" + fid
			if x.Kind == "delete" {
				x.Path = "/trash"
			}
		}
	}
	return x, err
}
func (s *Service) protect(ctx context.Context, uid string, x *Item) {
	if x.directory != "" {
		if ok, err := s.access.Can(ctx, uid, x.directory, access.ActionView); err != nil || !ok {
			x.Detail = "Объект больше недоступен"
			x.Path = ""
		}
	}
}

// @Summary История уведомлений за 30 дней
// @Tags notifications
// @Security BearerAuth
// @Param before query int false "Курсор"
// @Param unread query bool false "Только непрочитанные"
// @Success 200 {object} Page
// @Router /api/v1/notifications [get]
func (s *Service) list(w http.ResponseWriter, r *http.Request) {
	ctx, uid := r.Context(), user(r)
	var p Page
	q := r.URL.Query()
	before, err := strconv.ParseInt(q.Get("before"), 10, 64)
	if q.Get("before") != "" && (err != nil || before <= 0) {
		http.Error(w, "invalid cursor", 400)
		return
	}
	rows, err := s.db.Query(ctx, selection+` AND n.visible AND ($2::bigint=0 OR n.id<$2) AND (NOT $3::boolean OR NOT n.seen) ORDER BY n.id DESC LIMIT 21`, uid, before, q.Get("unread") == "true")
	if err != nil {
		respond(w, nil, err)
		return
	}
	p.Items, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Item, error) { return scan(row) })
	if err != nil {
		respond(w, nil, err)
		return
	}
	if len(p.Items) > 20 {
		p.Items = p.Items[:20]
		p.Next = p.Items[19].ID
	}
	for i := range p.Items {
		s.protect(ctx, uid, &p.Items[i])
	}
	err = s.db.QueryRow(ctx, `SELECT count(*),coalesce((SELECT (preferences->>'toasts')::boolean FROM notification_settings WHERE user_id=$1),true) FROM notifications WHERE recipient=$1 AND visible AND NOT seen AND created_at>now()-interval '30 days'`, uid).Scan(&p.Unread, &p.Toasts)
	respond(w, p, err)
}

package dashboard

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"sharedspace/internal/apperror"
	"sharedspace/internal/auth"
)

type Handler struct{ DB *pgxpool.Pool }
type File struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Folder    string `json:"folder"`
	Directory string `json:"directory"`
	Mime      string `json:"mime"`
	Size      int64  `json:"size"`
}
type Entry struct {
	File
	Created  time.Time `json:"created"`
	Position float64   `json:"position"`
	Room     string    `json:"room"`
	Count    int       `json:"count"`
	Owner    string    `json:"owner"`
}
type Overview struct {
	Layout    *Layout      `json:"layout"`
	Pins      []Pin        `json:"pins"`
	Memories  []FileMemory `json:"memories"`
	HasFiles  bool         `json:"hasFiles"`
	HasFolder bool         `json:"hasFolder"`
	HasLink   bool         `json:"hasLink"`
	Videos    []Entry      `json:"videos"`
	Sessions  []Entry      `json:"sessions"`
	Activity  []Entry      `json:"activity"`
}

const personal = `WITH RECURSIVE personal(id,name) AS (
 SELECT id,name FROM directories WHERE owner_id=$1 AND type='root' AND deleted_at IS NULL
 UNION ALL
 SELECT d.id,d.name FROM directories d JOIN personal p ON p.id=d.parent_id
 WHERE d.deleted_at IS NULL AND d.owner_id=$1 AND NOT EXISTS(SELECT FROM shared_directories s WHERE s.directory_id=d.id)
)`
const visible = personal + `, shared(id,name) AS (
 SELECT d.id,d.name FROM shared_directories s JOIN directories d ON d.id=s.directory_id
 WHERE d.deleted_at IS NULL AND (s.owner_id=$1 OR EXISTS(SELECT FROM shared_directory_members m WHERE m.shared_directory_id=s.id AND m.user_id=$1))
 AND NOT EXISTS (WITH RECURSIVE ancestors AS (SELECT d.parent_id AS id UNION ALL SELECT a.parent_id FROM directories a JOIN ancestors t ON t.id=a.id) SELECT FROM ancestors t JOIN directories a ON a.id=t.id WHERE a.deleted_at IS NOT NULL)
 UNION ALL SELECT d.id,d.name FROM directories d JOIN shared p ON p.id=d.parent_id
 WHERE d.deleted_at IS NULL AND NOT EXISTS(SELECT FROM shared_directories s WHERE s.directory_id=d.id)
), accessible AS (SELECT * FROM personal UNION ALL SELECT * FROM shared)`

func (h Handler) pick(ctx context.Context, uid, kind, last, scope string) (*File, error) {
	prefix, ok := map[string]string{"": "", "image": "image/", "audio": "audio/", "video": "video/", "document": "document"}[kind]
	if !ok || (scope != "" && scope != "accessible") || (last != "" && uuid.Validate(last) != nil) {
		return nil, apperror.Validation("Неверный фильтр или идентификатор файла")
	}
	var f File
	tree := personal + `, candidates AS (SELECT * FROM personal)`
	if scope == "accessible" {
		tree = visible + `, candidates AS (SELECT * FROM accessible)`
	}
	err := h.DB.QueryRow(ctx, tree+`
 SELECT f.id,f.filename,p.name,p.id,f.mime_type,f.size FROM candidates p JOIN files f ON f.directory_id=p.id
 WHERE (f.owner_id=$1 OR NOT EXISTS(SELECT FROM personal WHERE id=p.id)) AND f.deleted_at IS NULL AND
 (starts_with(f.mime_type,$2) OR ($2='document' AND (f.mime_type LIKE 'text/%' OR f.extension IN ('pdf','doc','docx','xls','xlsx','ppt','pptx','odt','ods','odp'))))
 ORDER BY (f.id=NULLIF($3,'')::uuid) ASC,random() LIMIT 1`, uid, prefix, last).Scan(&f.ID, &f.Name, &f.Folder, &f.Directory, &f.Mime, &f.Size)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	return &f, err
}

// @Summary Случайный файл
// @Tags dashboard
// @Security BearerAuth
// @Param type query string false "Тип файла" Enums(image,audio,video,document)
// @Param scope query string false "Включить доступные общие папки" Enums(accessible)
// @Param last query string false "Предыдущий файл"
// @Success 200 {object} File
// @Success 204
// @Failure 400 {object} apperror.Response
// @Router /api/v1/files/random [get]
func (h Handler) Random(w http.ResponseWriter, r *http.Request) error {
	c, ok := auth.ClaimsFromCtx(r.Context())
	if !ok {
		return apperror.Forbidden("Требуется вход")
	}
	q := r.URL.Query()
	f, err := h.pick(r.Context(), c.UserID, q.Get("type"), q.Get("last"), q.Get("scope"))
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "private, no-store")
	if f == nil {
		w.WriteHeader(http.StatusNoContent)
		return nil
	}
	w.Header().Set("Content-Type", "application/json")
	return json.NewEncoder(w).Encode(f)
}

func (h Handler) overview(ctx context.Context, uid string) (Overview, error) {
	var o Overview
	err := h.DB.QueryRow(ctx, personal+` SELECT EXISTS(SELECT FROM files f JOIN personal p ON p.id=f.directory_id WHERE f.owner_id=$1 AND f.deleted_at IS NULL),
 EXISTS(SELECT FROM shared_directories s JOIN directories d ON d.id=s.directory_id WHERE s.owner_id=$1 AND d.deleted_at IS NULL),
 EXISTS(SELECT FROM share_links WHERE created_by=$1)`, uid).Scan(&o.HasFiles, &o.HasFolder, &o.HasLink)
	if err != nil {
		return o, err
	}
	rows, err := h.DB.Query(ctx, visible+`, chosen AS (
 (SELECT 'activity' AS kind,f.id FROM files f JOIN accessible d ON d.id=f.directory_id WHERE f.deleted_at IS NULL AND (f.owner_id=$1 OR EXISTS(SELECT FROM shared WHERE id=d.id)) ORDER BY f.created_at DESC,f.id LIMIT 8)
 UNION ALL
 (SELECT 'video',f.id FROM video_progress v JOIN files f ON f.id=v.file_id JOIN accessible d ON d.id=f.directory_id WHERE v.account=$1 AND v.position>0 AND f.object_key=v.source_key AND f.deleted_at IS NULL AND f.mime_type LIKE 'video/%' ORDER BY f.updated_at DESC,f.id LIMIT 3)
 UNION ALL
 (SELECT 'room',f.id FROM media_rooms r JOIN shared d ON d.id=r.directory JOIN files f ON f.directory_id=d.id AND f.id=NULLIF(r.state->>'File','')::uuid WHERE r.expires>now() AND f.deleted_at IS NULL ORDER BY r.expires DESC LIMIT 10)
 )
 SELECT c.kind,f.id,f.filename,d.name,d.id,f.mime_type,f.size,f.created_at,coalesce(v.position,0),coalesce(r.id::text,''), (SELECT count(*) FROM jsonb_object_keys(r.state->'Joined')),u.username
 FROM chosen c JOIN files f ON f.id=c.id JOIN accessible d ON d.id=f.directory_id JOIN users u ON u.id=f.owner_id
 LEFT JOIN video_progress v ON v.file_id=f.id AND v.account=$1 AND v.source_key=f.object_key
 LEFT JOIN media_rooms r ON c.kind='room' AND r.directory=d.id ORDER BY f.created_at DESC,f.id`, uid)
	if err != nil {
		return o, err
	}
	defer rows.Close()
	o.Activity = []Entry{}
	o.Sessions = []Entry{}
	o.Videos = []Entry{}
	for rows.Next() {
		var e Entry
		var kind string
		if err = rows.Scan(&kind, &e.ID, &e.Name, &e.Folder, &e.Directory, &e.Mime, &e.Size, &e.Created, &e.Position, &e.Room, &e.Count, &e.Owner); err != nil {
			return o, err
		}
		switch kind {
		case "room":
			o.Sessions = append(o.Sessions, e)
		case "video":
			o.Videos = append(o.Videos, e)
		default:
			o.Activity = append(o.Activity, e)
		}
	}
	return o, rows.Err()
}

// @Summary Сводка личного кабинета
// @Tags dashboard
// @Security BearerAuth
// @Param timezone query string false "Часовой пояс IANA, по умолчанию UTC"
// @Success 200 {object} Overview
// @Router /api/v1/dashboard [get]
func (h Handler) Get(w http.ResponseWriter, r *http.Request) error {
	c, ok := auth.ClaimsFromCtx(r.Context())
	if !ok {
		return apperror.Forbidden("Требуется вход")
	}
	zone := r.URL.Query().Get("timezone")
	if zone == "" {
		zone = "UTC"
	}
	var valid bool
	if err := h.DB.QueryRow(r.Context(), "SELECT EXISTS(SELECT FROM pg_timezone_names WHERE name=$1)", zone).Scan(&valid); err != nil {
		return apperror.WrapInternal("Часовой пояс", err)
	}
	if !valid {
		return apperror.Validation("Неверный часовой пояс")
	}
	o, err := h.overview(r.Context(), c.UserID)
	if err == nil {
		err = h.DB.QueryRow(r.Context(), "SELECT (SELECT layout FROM dashboard_layouts WHERE account=$1)", c.UserID).Scan(&o.Layout)
	}
	if err == nil {
		o.Pins, err = h.pins(r.Context(), c.UserID)
	}
	if err == nil {
		o.Memories, err = h.memories(r.Context(), c.UserID, zone, time.Now())
	}
	if err != nil {
		return apperror.WrapInternal("Загрузка дашборда", err)
	}
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Content-Type", "application/json")
	return json.NewEncoder(w).Encode(o)
}

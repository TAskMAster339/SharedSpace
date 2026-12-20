package media

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"net/http"
	"sharedspace/internal/access"
	"sharedspace/internal/apperror"
	"sharedspace/internal/auth"
	"time"
)

type Handler struct{ DB *pgxpool.Pool }
type Request struct {
	Duration, Rate                                           float64
	Active, Notify, Muted, Automatic                         bool
	Action                                                   string
	Directory, File, Room, Device, Target, Name, Command, ID string
	Invite                                                   []string
	Position, Volume                                         float64
	Shuffle                                                  bool
	Repeat, FavoriteCursor                                   string
	Playing, Control, Audio                                  bool
	Revision                                                 int64
	Order                                                    []string
}
type Progress struct {
	Position float64
	Revision int64
}

var denied = apperror.Forbidden("Нет доступа к воспроизведению")
var stale = apperror.Conflict("Состояние плеера изменилось")
var invalid = apperror.Validation("Некорректная команда плеера")

type service struct {
	pgx.Tx
	ctx   context.Context
	uid   string
	check *access.Checker
	now   int64
}

func valid(id string) bool {
	v, e := uuid.Parse(id)
	return e == nil && id == v.String() && v != uuid.Nil
}
func (q Request) validate() error {
	if q.Duration < 0 || q.Duration > 31536000 || q.Rate < 0 || q.Rate > 4 || len(q.FavoriteCursor) > 1024 || len(q.Repeat) > 12 || q.Position < 0 || q.Position > 31536000 || q.Volume < 0 || q.Volume > 1 || len(q.Name) > 100 || len(q.Order) > 1000 || len(q.Invite) > 500 {
		return invalid
	}
	for _, ids := range [][]string{{q.Directory, q.File, q.Room, q.Device, q.Target, q.ID}, q.Order, q.Invite} {
		for _, id := range ids {
			if id != "" && !valid(id) {
				return invalid
			}
		}
	}
	return nil
}

// @Summary Прогресс видео, устройства и совместные сеансы
// @Description Команда switch меняет файл в общей папке, сохраняя участников и позиции. Требуются Directory, Room, Device, Revision, File и Playing.
// @Tags media
// @Security BearerAuth
// @Description heartbeat сообщает Active, Duration, Rate и режимы. Notify оповещает другие устройства об изменении. Команды modes, mute, rate, automatic и stop адресованы устройству аккаунта.
// @Accept json
// @Produce json
// @Param request body Request true "Команда плеера"
// @Success 200 {object} object
// @Failure 403 {object} object
// @Failure 409 {object} object
// @Router /api/v1/media [post]
func (h Handler) Serve(w http.ResponseWriter, r *http.Request) error {
	var q Request
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 65536)).Decode(&q) != nil || q.validate() != nil {
		return invalid
	}
	c, ok := auth.ClaimsFromCtx(r.Context())
	if !ok {
		return denied
	}
	ctx := r.Context()
	tx, e := h.DB.Begin(ctx)
	if e != nil {
		return e
	}
	defer tx.Rollback(ctx)
	s := service{tx, ctx, c.UserID, access.NewChecker(tx, access.NewRepository()), time.Now().UnixMilli()}
	var result any
	switch q.Action {
	case "progress", "save":
		result, e = s.progress(q)
	case "heartbeat", "command", "devices", "ack", "disconnect":
		result, e = s.device(q)
	default:
		result, e = s.room(q)
	}
	if e != nil {
		return e
	}
	if e = tx.Commit(ctx); e != nil {
		return e
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	return json.NewEncoder(w).Encode(result)
}
func (s service) progress(q Request) (Progress, error) {
	var p Progress
	var dir, key string
	if !valid(q.File) {
		return p, invalid
	}
	err := s.QueryRow(s.ctx, `SELECT f.directory_id,f.object_key FROM files f JOIN directories d ON d.id=f.directory_id WHERE f.id=$1 AND f.mime_type LIKE 'video/%' AND f.deleted_at IS NULL AND d.deleted_at IS NULL FOR SHARE OF f`, q.File).Scan(&dir, &key)
	if err != nil {
		return p, denied
	}
	if ok, e := s.check.Can(s.ctx, s.uid, dir, access.ActionView); e != nil || !ok {
		return p, denied
	}
	if q.Action == "progress" {
		if _, err = s.Exec(s.ctx, `UPDATE video_progress SET source_key=$3,position=0,revision=revision+1 WHERE account=$1 AND file_id=$2 AND source_key<>$3`, s.uid, q.File, key); err != nil {
			return p, err
		}
		err = s.QueryRow(s.ctx, `SELECT position,revision FROM video_progress WHERE account=$1 AND file_id=$2`, s.uid, q.File).Scan(&p.Position, &p.Revision)
		if errors.Is(err, pgx.ErrNoRows) {
			return p, nil
		}
		return p, err
	}
	err = s.QueryRow(s.ctx, `INSERT INTO video_progress AS v(account,file_id,source_key,position,revision)
 SELECT $1,$2,$3,$4,1 WHERE $5::bigint=0 OR EXISTS (SELECT FROM video_progress WHERE account=$1 AND file_id=$2 AND source_key=$3)
 ON CONFLICT(account,file_id) DO UPDATE SET position=excluded.position,revision=v.revision+1,source_key=excluded.source_key WHERE v.revision=$5 RETURNING position,revision`, s.uid, q.File, key, q.Position, q.Revision).Scan(&p.Position, &p.Revision)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, stale
	}
	return p, err
}
func (s service) signal(uid string) error {
	_, e := s.Exec(s.ctx, "SELECT pg_notify('inbox',$1)", uid+":media:")
	return e
}

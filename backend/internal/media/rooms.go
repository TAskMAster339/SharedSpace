package media

import (
	"errors"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"time"
)

type Person struct {
	ID, Name string
	Online   bool
}
type Clip struct {
	ID, Name string
	Audio    bool
}
type Room struct {
	Positions               map[string]float64 `json:",omitempty"`
	ChangedBy               string             `json:",omitempty"`
	ID, Host, File, Device  string
	Playing, Control, Audio bool
	Position                float64
	Updated, Revision       int64
	Joined                  map[string]int64
	Invited                 map[string]bool `json:",omitempty"`
}
type View struct {
	Folder  string
	Members []Person
	Files   []Clip
	Room    *Room
	Now     int64
}

func (s service) roster(dir string) (View, error) {
	v := View{Now: s.now, Files: []Clip{}}
	if !valid(dir) {
		return v, invalid
	}
	shared, e := s.check.GetSharedDirectoryID(s.ctx, s.uid, dir)
	if e != nil || shared == nil {
		return v, denied
	}
	rows, e := s.Query(s.ctx, `SELECT u.id,u.username, EXISTS(SELECT FROM media_devices md WHERE md.account=u.id AND md.expires>now()) FROM users u WHERE u.id IN (
 SELECT owner_id FROM shared_directories WHERE id=$1 UNION SELECT user_id FROM shared_directory_members WHERE shared_directory_id=$1)
 AND NOT EXISTS (WITH RECURSIVE tree AS (SELECT id,parent_id,deleted_at FROM directories WHERE id=$2 UNION ALL SELECT d.id,d.parent_id,d.deleted_at FROM directories d JOIN tree t ON t.parent_id=d.id) SELECT FROM tree WHERE deleted_at IS NOT NULL) ORDER BY u.username`, *shared, dir)
	if e != nil {
		return v, e
	}
	v.Members, e = pgx.CollectRows(rows, pgx.RowToStructByPos[Person])
	if e != nil {
		return v, e
	}
	if !v.member(s.uid) {
		return v, denied
	}
	if e = s.QueryRow(s.ctx, "SELECT name FROM directories WHERE id=$1", dir).Scan(&v.Folder); e != nil {
		return v, e
	}
	rows, e = s.Query(s.ctx, `SELECT id,filename,mime_type LIKE 'audio/%' FROM files WHERE directory_id=$1 AND deleted_at IS NULL AND (mime_type LIKE 'audio/%' OR mime_type LIKE 'video/%') ORDER BY filename,id`, dir)
	if e != nil {
		return v, e
	}
	v.Files, e = pgx.CollectRows(rows, pgx.RowToStructByPos[Clip])
	return v, e
}
func (v View) member(id string) bool {
	for _, p := range v.Members {
		if p.ID == id {
			return true
		}
	}
	return false
}
func (v View) has(id string, audio bool) bool {
	for _, f := range v.Files {
		if f.ID == id && f.Audio == audio {
			return true
		}
	}
	return false
}
func (s service) room(q Request) (View, error) {
	v, e := s.roster(q.Directory)
	if e != nil {
		return v, e
	}
	if q.Action == "create" {
		if _, e = s.Exec(s.ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1,0))", q.Directory); e != nil {
			return v, e
		}
	}
	var r Room
	e = s.QueryRow(s.ctx, "SELECT state FROM media_rooms WHERE directory=$1 AND expires>now() FOR UPDATE", q.Directory).Scan(&r)
	if e != nil && !errors.Is(e, pgx.ErrNoRows) {
		return v, e
	}
	if !v.member(r.Host) {
		r = Room{}
	}
	if q.Action == "create" {
		if r.ID != "" {
			return v, stale
		}
		if !valid(q.Device) || !v.has(q.File, q.Audio) {
			return v, denied
		}
		r = Room{ID: uuid.NewString(), Host: s.uid, Device: q.Device, File: q.File, Audio: q.Audio, Position: q.Position, Updated: s.now, Joined: map[string]int64{}, Revision: 1}
	} else if r.ID == "" {
		if q.Action == "inspect" {
			return v, nil
		}
		return v, stale
	} else if q.Action != "inspect" && q.Room != r.ID {
		return v, stale
	}
	host := r.Host == s.uid && r.Device == q.Device
	dirty := false
	for id, last := range r.Joined {
		if !v.member(id) || s.now-last > 60000 {
			delete(r.Joined, id)
			dirty = true
		}
	}
	if r.File != "" && !v.has(r.File, r.Audio) {
		r.File = ""
		r.Playing = false
		r.Position = 0
		r.Revision++
		dirty = true
	}
	if r.Invited == nil {
		r.Invited = map[string]bool{}
	}
	switch q.Action {
	case "inspect":
	case "create", "join":
		if r.Host == s.uid && !host {
			return v, denied
		}
		dirty = true
		r.Joined[s.uid] = s.now
	case "pulse", "playback", "invite", "control", "leave", "end", "switch":
		if r.Joined[s.uid] == 0 || r.Host == s.uid && !host {
			return v, denied
		}
		r.Joined[s.uid] = s.now
		if q.Action != "pulse" {
			dirty = true
		}
		switch q.Action {
		case "leave", "end":
			if host {
				r.ID = ""
			} else if q.Action == "leave" {
				delete(r.Joined, s.uid)
			} else {
				return v, denied
			}
		case "control":
			if !host {
				return v, denied
			}
			r.Control = q.Control
			r.Revision++
		case "playback", "switch":
			if !host && !r.Control {
				return v, denied
			}
			if q.Revision != r.Revision {
				return v, stale
			}
			if q.Action == "switch" {
				if q.File == r.File {
					return v, stale
				}
				if !v.has(q.File, true) && !v.has(q.File, false) {
					return v, denied
				}
				if r.Positions == nil {
					r.Positions = make(map[string]float64)
				}
				if r.File != "" {
					pos := r.Position
					if r.Playing {
						pos += float64(max(0, s.now-r.Updated)) / 1000
					}
					if q.Command != "ended" {
						r.Positions[r.File] = pos
					}
				}
				r.Audio = v.has(q.File, true)
				r.Position = r.Positions[q.File]
				delete(r.Positions, q.File)
			} else {
				if !v.has(q.File, r.Audio) {
					return v, denied
				}
				r.Position = q.Position
			}
			if q.File != r.File {
				r.ChangedBy = s.uid
			}
			r.File = q.File
			r.Playing = q.Playing
			r.Updated = s.now
			r.Revision++

		}
	default:
		return v, invalid
	}
	if q.Action == "create" || q.Action == "invite" {
		if !host {
			return v, denied
		}
		for _, id := range q.Invite {
			if !v.member(id) {
				return v, denied
			}
			if r.Invited[id] || id == s.uid || r.Joined[id] != 0 {
				continue
			}
			if _, e = s.Exec(s.ctx, "SELECT notify_user($1,'session',$2,$3)", id, s.uid, r.ID); e != nil {
				return v, e
			}
			r.Invited[id] = true
		}
	}
	if r.ID == "" {
		_, e = s.Exec(s.ctx, "DELETE FROM media_rooms WHERE directory=$1", q.Directory)
	} else if dirty || q.Action == "pulse" {
		_, e = s.Exec(s.ctx, `INSERT INTO media_rooms(directory,id,host,state,expires) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(directory) DO UPDATE SET id=excluded.id,host=excluded.host,state=excluded.state,expires=excluded.expires`, q.Directory, r.ID, r.Host, r, time.UnixMilli(r.Joined[r.Host]+60000))
	}
	if e != nil {
		return v, e
	}
	if dirty {
		for _, m := range v.Members {
			if e = s.signal(m.ID); e != nil {
				return v, e
			}
		}
	}
	if r.ID != "" {
		r.Positions = nil
		r.Invited = nil
		r.Device = ""
		v.Room = &r
	}
	return v, nil
}

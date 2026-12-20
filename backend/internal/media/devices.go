package media

import (
	"errors"
	"github.com/jackc/pgx/v5"
	"sharedspace/internal/access"
)

type Device struct {
	Device, Name, File, ID, Command, Target string
	Shuffle                                 bool
	Repeat, FavoriteCursor                  string
	Playing, Audio                          bool
	Position, Volume                        float64
	Updated                                 int64
	Order                                   []string
}
type Devices struct {
	List    []Device
	Pending *Device
}

func (s service) device(q Request) (Devices, error) {
	var out Devices
	if !valid(q.Device) {
		return out, invalid
	}
	d := Device{Device: q.Device, Name: q.Name, Playing: q.Playing, File: q.File, Audio: q.Audio, Position: q.Position, Volume: q.Volume, Updated: s.now, ID: q.ID, Command: q.Command, Target: q.Target, Order: q.Order, Shuffle: q.Shuffle, Repeat: q.Repeat, FavoriteCursor: q.FavoriteCursor}
	var err error
	switch q.Action {
	case "disconnect":
		_, err = s.Exec(s.ctx, "DELETE FROM media_devices WHERE account=$1 AND device=$2", s.uid, q.Device)
		if err == nil {
			err = s.signal(s.uid)
		}
		return out, err
	case "heartbeat":
		_, err = s.Exec(s.ctx, `INSERT INTO media_devices(account,device,state,expires) VALUES($1,$2,$3,now()+interval '30 seconds')
 ON CONFLICT(account,device) DO UPDATE SET state=excluded.state,expires=excluded.expires`, s.uid, q.Device, d)
	case "command":
		if !valid(q.Target) || !valid(q.ID) || q.Target == q.Device {
			return out, invalid
		}
		tag, e := s.Exec(s.ctx, "INSERT INTO media_commands(account,id) VALUES($1,$2) ON CONFLICT DO NOTHING", s.uid, q.ID)
		if e != nil {
			return out, e
		}
		if tag.RowsAffected() != 1 {
			return out, stale
		}
		switch q.Command {
		case "prepare", "start":
			if !valid(q.File) {
				return out, invalid
			}
			var dir string
			if e := s.QueryRow(s.ctx, "SELECT directory_id FROM files WHERE id=$1 AND deleted_at IS NULL", q.File).Scan(&dir); e != nil {
				return out, denied
			}
			if ok, e := s.check.Can(s.ctx, s.uid, dir, access.ActionView); e != nil || !ok {
				return out, denied
			}
		case "play", "pause", "seek", "next", "previous", "volume":
		default:
			return out, invalid
		}
		var target string
		err = s.QueryRow(s.ctx, `UPDATE media_devices SET pending=$3 WHERE account=$1 AND device=$2 AND expires>now()
 AND (pending IS NULL OR (pending->>'Updated')::bigint < $4::bigint) AND state->>'ID'<>$5 RETURNING device`, s.uid, q.Target, d, s.now-10000, q.ID).Scan(&target)
		if errors.Is(err, pgx.ErrNoRows) {
			return out, stale
		}
	case "ack":
		if !valid(q.ID) || (q.Command != "ok" && q.Command != "error") {
			return out, invalid
		}
		var target string
		err = s.QueryRow(s.ctx, `UPDATE media_devices SET pending=NULL,state=$3 WHERE account=$1 AND device=$2 AND pending->>'ID'=$4 AND (pending->>'Updated')::bigint >= $5::bigint AND expires>now() RETURNING device`, s.uid, q.Device, d, q.ID, s.now-10000).Scan(&target)
		if errors.Is(err, pgx.ErrNoRows) {
			return out, stale
		}
	}
	if err != nil {
		return out, err
	}
	if q.Action == "ack" || q.Action == "command" {
		if err = s.signal(s.uid); err != nil {
			return out, err
		}
	}
	rows, err := s.Query(s.ctx, `SELECT state,CASE WHEN device=$2 AND (pending->>'Updated')::bigint >= $3::bigint THEN pending END FROM media_devices WHERE account=$1 AND expires>now() ORDER BY device`, s.uid, q.Device, s.now-10000)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var item Device
		var pending *Device
		if err = rows.Scan(&item, &pending); err != nil {
			return out, err
		}
		out.List = append(out.List, item)
		if pending != nil {
			out.Pending = pending
		}
	}
	return out, rows.Err()
}

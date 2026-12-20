package media

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http/httptest"
	"os"
	"sharedspace/internal/auth"
	"sharedspace/internal/middleware"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"sharedspace/internal/database"
)

func TestMediaIntegration(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	schema := "live_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec("CREATE SCHEMA " + schema)
	defer exec("DROP SCHEMA " + schema + " CASCADE")
	if err := database.Migrate(ctx, pool, "../database/migrations"); err != nil {
		t.Fatal(err)
	}
	migration := func(direction string) {
		b, e := os.ReadFile("../database/migrations/026_media." + direction + ".sql")
		if e != nil {
			t.Fatal(e)
		}
		exec(string(b))
	}
	migration("down")
	owner, member, other := uuid.NewString(), uuid.NewString(), uuid.NewString()
	root, folder, nested, shared := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec(`INSERT INTO users(id,username,email,password_hash,storage_quota,storage_used)
 VALUES($1,'alice','a@test','x',100,0),($2,'bob','b@test','x',100,0),($3,'eve','e@test','x',100,0)`, owner, member, other)
	exec("INSERT INTO directories(id,name,type,owner_id) VALUES($1,'root','root',$2)", root, owner)
	exec("INSERT INTO directories(id,name,parent_id,owner_id) VALUES($1,'team',$2,$3),($4,'draft',$1,$3)", folder, root, owner, nested)
	exec("INSERT INTO shared_directories(id,directory_id,owner_id) VALUES($1,$2,$3)", shared, folder, owner)
	exec("INSERT INTO shared_directory_members(shared_directory_id,user_id,role) VALUES($1,$2,'viewer')", shared, member)
	file, device := uuid.NewString(), uuid.NewString()
	exec(`INSERT INTO files(id,directory_id,owner_id,filename,extension,mime_type,size,object_key) VALUES($1,$2,$3,'old.mp4','mp4','video/mp4',1,'old')`, file, folder, owner)
	migration("up")
	call := func(user string, q Request, status int, result any) {
		t.Helper()
		b, _ := json.Marshal(q)
		r := httptest.NewRequest("POST", "/media", bytes.NewReader(b))
		r = r.WithContext(auth.SetClaims(ctx, &auth.Claims{UserID: user}))
		w := httptest.NewRecorder()
		middleware.AppError(Handler{DB: pool}.Serve)(w, r)
		if w.Code != status {
			t.Fatalf("%s: %d %s", q.Action, w.Code, w.Body.String())
		}
		if result != nil {
			if err := json.Unmarshal(w.Body.Bytes(), result); err != nil {
				t.Fatal(err)
			}
		}
	}
	var progress Progress
	save := Request{Action: "save", File: file, Position: 20}
	call(owner, save, 200, &progress)
	if progress.Position != 20 || progress.Revision != 1 {
		t.Fatal(progress)
	}
	call(owner, save, 409, nil)
	call(other, save, 403, nil)
	call(member, Request{Action: "progress", File: file}, 200, &progress)
	if progress.Position != 0 {
		t.Fatal(progress)
	}
	exec("UPDATE files SET object_key='replacement' WHERE id=$1", file)
	save.Revision = 1
	call(owner, save, 409, nil)
	call(owner, Request{Action: "progress", File: file}, 200, &progress)
	if progress.Position != 0 || progress.Revision != 2 {
		t.Fatal(progress)
	}
	save.Revision = progress.Revision
	call(owner, save, 200, nil)
	create := Request{Action: "create", File: file, Directory: folder, Device: device, Invite: []string{member, member}}
	call(other, create, 403, nil)
	call(owner, Request{Action: "create", Directory: root, File: file, Device: device}, 403, nil)
	var v View
	call(owner, create, 200, &v)
	call(member, create, 409, nil)
	var invitations int
	if e := pool.QueryRow(ctx, "SELECT count(*) FROM notifications WHERE kind='session'").Scan(&invitations); e != nil || invitations != 1 {
		t.Fatal(invitations, e)
	}
	q := Request{Action: "join", Room: v.Room.ID, Directory: folder, File: file, Device: uuid.NewString(), Revision: 1}
	call(member, q, 200, nil)
	q.Action = "playback"
	call(member, q, 403, nil)
	q.Device = device
	q.Position = 19
	call(owner, q, 200, nil)
	call(owner, q, 409, nil)
	song := uuid.NewString()
	exec(`INSERT INTO files(id,directory_id,owner_id,filename,extension,mime_type,size,object_key) VALUES($1,$2,$3,'song.mp3','mp3','audio/mpeg',1,'song')`, song, folder, owner)
	q.Action = "switch"
	q.File = song
	q.Revision = 2
	call(member, q, 403, nil)
	call(owner, q, 200, &v)
	if !v.Room.Audio || v.Room.File != song || v.Room.Position != 0 || v.Room.ChangedBy != owner || v.Room.Joined[member] == 0 {
		t.Fatal(v.Room)
	}
	call(owner, q, 409, nil)
	q.Revision = 3
	q.File = uuid.NewString()
	call(owner, q, 403, nil)
	q.File = file
	call(owner, q, 200, &v)
	if v.Room.Audio || v.Room.Position != 19 || v.Room.File != file {
		t.Fatal(v.Room)
	}
	exec("DELETE FROM shared_directory_members WHERE user_id=$1", member)
	q.Action = "pulse"
	call(member, q, 403, nil)
	exec("UPDATE files SET directory_id=$1 WHERE id=$2", nested, file)
	call(owner, q, 200, &v)
	if v.Room.File != "" {
		t.Fatal("moved file still available")
	}
	target := uuid.NewString()
	var snapshot Devices
	call(owner, Request{Action: "heartbeat", Device: target, File: file, Active: true, Notify: true, Duration: 120, Rate: 1.5, Position: 7, Repeat: "track", Shuffle: true}, 200, &snapshot)
	if len(snapshot.List) != 1 || !snapshot.List[0].Active || snapshot.List[0].Duration != 120 || snapshot.List[0].Playing || snapshot.Now < snapshot.List[0].Updated {
		t.Fatal(snapshot)
	}
	var isolated Devices
	call(other, Request{Action: "devices", Device: device}, 200, &isolated)
	if len(isolated.List) != 0 {
		t.Fatal(isolated)
	}
	call(owner, Request{Action: "command", Device: device, Target: target, ID: uuid.NewString(), Command: "rate", Rate: 0}, 400, nil)
	command := Request{Action: "command", Device: device, Target: target, Command: "pause", ID: uuid.NewString()}
	call(other, command, 409, nil)
	call(owner, command, 200, nil)
	call(owner, command, 409, nil)
	var devices Devices
	call(owner, Request{Action: "devices", Device: target}, 200, &devices)
	if devices.Pending == nil || devices.Pending.ID != command.ID {
		t.Fatal(devices)
	}
	call(owner, Request{Action: "ack", Device: target, ID: command.ID, Command: "ok"}, 200, nil)
	call(owner, command, 409, nil)
	migration("down")
	migration("up")
	call(owner, Request{Action: "progress", File: file}, 200, &progress)
	if progress.Position != 0 {
		t.Fatal(progress)
	}
}
func TestInvalidMedia(t *testing.T) {
	for _, q := range []Request{{File: "bad"}, {Duration: -1}, {Rate: 5}, {Volume: 2}, {Position: -1}, {Invite: []string{"invalid"}}} {
		if q.validate() == nil {
			t.Fatal(q)
		}
	}
}

package notifications

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"sharedspace/internal/database"
)

func TestLiveDirectorySignals(t *testing.T) {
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
		b, e := os.ReadFile("../database/migrations/025_live_files." + direction + ".sql")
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
	exec(`INSERT INTO notification_settings VALUES($1,'{"app":{"role":false,"removed":false},"email":{"role":false,"removed":false}}')`, member)
	exec(`INSERT INTO files(directory_id,owner_id,filename,extension,mime_type,size,object_key) VALUES($1,$2,'old.txt','txt','text/plain',1,'old')`, nested, owner)
	exec(`INSERT INTO share_links(file_id,token,access_type,created_by) SELECT id,'old-link','public',owner_id FROM files`)
	migration("up")
	listener, err := pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Release()
	if _, err = listener.Exec(ctx, "LISTEN directory_sync"); err != nil {
		t.Fatal(err)
	}
	check := func(expected ...string) {
		t.Helper()
		marker := uuid.NewString()
		exec("SELECT pg_notify('directory_sync',$1)", marker)
		seen := map[string]int{}
		for {
			n, err := listener.Conn().WaitForNotification(ctx)
			if err != nil {
				t.Fatal(err)
			}
			if n.Payload == marker {
				break
			}
			if strings.HasPrefix(n.Payload, owner) || strings.HasPrefix(n.Payload, member) || strings.HasPrefix(n.Payload, other) {
				seen[n.Payload]++
			}
		}
		if len(seen) != len(expected) {
			t.Fatalf("got %v, want %v", seen, expected)
		}
		for _, value := range expected {
			if seen[value] != 1 {
				t.Fatalf("got %v, want %v", seen, expected)
			}
		}
	}
	a, b, personal := owner+":files:"+shared, member+":files:"+shared, owner+":files:personal"
	exec("BEGIN; UPDATE files SET filename='rollback'; ROLLBACK")
	check()
	exec("UPDATE files SET filename='new.txt',object_key='version2'")
	check(a, b)
	exec("UPDATE files SET directory_id=$1", root)
	check(a, b, personal)
	exec("UPDATE files SET deleted_at=now()")
	check(personal)
	exec("UPDATE files SET deleted_at=NULL,directory_id=$1", nested)
	check(a, b)
	exec("UPDATE directories SET name='changed' WHERE id=$1", nested)
	check(a, b)
	exec("UPDATE shared_directory_members SET role='editor'")
	check(member + ":access:")
	exec("DELETE FROM shared_directory_members")
	check(member + ":access:")
	exec(`INSERT INTO files(directory_id,owner_id,filename,extension,mime_type,size,object_key)
 SELECT $1,$2,'copy'||i,'txt','text/plain',2,'copy'||i FROM generate_series(1,12) i`, nested, owner)
	check(a)
	migration("down")
	exec("UPDATE files SET size=3")
	check()
	var count int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM files JOIN share_links ON file_id=files.id WHERE token='old-link'").Scan(&count); err != nil || count != 1 {
		t.Fatal(count, err)
	}
}

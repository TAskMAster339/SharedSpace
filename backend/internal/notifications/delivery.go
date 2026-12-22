package notifications

import (
	"context"
	"errors"
	"html"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/net/websocket"
)

func (s *Service) listen(ctx context.Context) {
	for ctx.Err() == nil {
		conn, err := s.db.Acquire(ctx)
		if err == nil {
			_, err = conn.Exec(ctx, "LISTEN inbox; LISTEN directory_sync")
			if err == nil {
				s.broadcast("", "sync:")
			}
			for err == nil {
				n, e := conn.Conn().WaitForNotification(ctx)
				err = e
				if e == nil {
					uid, data, _ := strings.Cut(n.Payload, ":")
					s.broadcast(uid, data)
				}
			}
			conn.Release()
		}
		log.Printf("notification listener: %v", err)
		time.Sleep(2 * time.Second)
	}
}
func (s *Service) broadcast(uid, data string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if uid != "" {
		sendSignal(s.clients[uid], data)
		return
	}
	for _, clients := range s.clients {
		sendSignal(clients, data)
	}
}
func sendSignal(clients map[chan string]bool, data string) {
	for ch := range clients {
		select {
		case ch <- data:
		default:
			close(ch)
			delete(clients, ch)
		}
	}
}
func (s *Service) stream(w http.ResponseWriter, r *http.Request) {
	origin := r.Header.Get("Origin")
	if origin != s.origin && !(s.origin == "http://localhost" && origin == "http://localhost:3000") {
		http.Error(w, "origin", 403)
		return
	}
	websocket.Handler(s.connect).ServeHTTP(w, r)
}
func (s *Service) connect(ws *websocket.Conn) {
	ws.MaxPayloadBytes = 8192
	ws.SetDeadline(time.Now().Add(5 * time.Second))
	var token string
	if websocket.Message.Receive(ws, &token) != nil {
		return
	}
	c, err := s.auth.ParseAccessToken(token)
	if err != nil {
		return
	}
	ws.SetDeadline(time.Time{})
	ch := make(chan string, 32)
	s.mu.Lock()
	if s.clients[c.UserID] == nil {
		s.clients[c.UserID] = map[chan string]bool{}
	}
	s.clients[c.UserID][ch] = true
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		delete(s.clients[c.UserID], ch)
		if len(s.clients[c.UserID]) == 0 {
			delete(s.clients, c.UserID)
		}
		s.mu.Unlock()
	}()
	done := make(chan struct{})
	go func() { defer close(done); var extra string; websocket.Message.Receive(ws, &extra) }()
	tick := time.NewTicker(25 * time.Second)
	defer tick.Stop()
	liveFiles := ws.Request().URL.Query().Get("files") == "1"
	data := "sync:"
	for {
		if _, err := s.auth.ParseAccessToken(token); err != nil {
			return
		}
		if (data != "media:" || ws.Request().URL.Query().Get("media") == "1") && (liveFiles || !(strings.HasPrefix(data, "files:") || data == "access:")) {
			ws.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if websocket.Message.Send(ws, data) != nil {
				return
			}
		}
		select {
		case <-done:
			return
		case <-tick.C:
			data = "ping:"
		case v, ok := <-ch:
			if !ok {
				return
			}
			data = v
		}
	}
}
func (s *Service) worker(ctx context.Context) {
	var next, notices time.Time
	for ctx.Err() == nil {
		if time.Now().After(next) {
			if _, err := s.db.Exec(ctx, "DELETE FROM notifications WHERE created_at<now()-interval '30 days'; DELETE FROM media_rooms WHERE expires<now(); DELETE FROM media_devices WHERE expires<now(); DELETE FROM media_commands WHERE created<now()-interval '1 day'"); err != nil {
				log.Printf("notification cleanup: %v", err)
			}
			next = time.Now().Add(time.Hour)
		}
		if time.Now().After(notices) {
			if _, err := s.db.Exec(ctx, "DELETE FROM ownership_transfers WHERE expires_at<=now()"); err != nil {
				log.Printf("ownership expiry: %v", err)
			}
			if _, err := s.db.Exec(ctx, subscriptionNotices); err != nil {
				log.Printf("subscription reminders: %v", err)
			}
			notices = time.Now().Add(time.Minute)
		}
		err := s.deliver(ctx)
		if err != nil {
			if !errors.Is(err, pgx.ErrNoRows) {
				log.Printf("notification delivery: %v", err)
			}
			time.Sleep(2 * time.Second)
		}
	}
}
func (s *Service) deliver(ctx context.Context) error {
	var uid, email string
	var id int64
	var attempts int
	err := s.db.QueryRow(ctx, `UPDATE notifications n SET attempts=attempts+1,mail_due=now()+interval '5 minutes'
 FROM users u WHERE u.id=n.recipient AND u.activated AND n.id=(SELECT a.id FROM notifications a JOIN users b ON b.id=a.recipient
 WHERE b.activated AND a.mail_due<=now() AND a.attempts<3 AND a.created_at>now()-interval '30 days' ORDER BY a.mail_due LIMIT 1 FOR UPDATE OF a SKIP LOCKED)
 RETURNING n.recipient,n.id,u.email,n.attempts`).Scan(&uid, &id, &email, &attempts)
	if err != nil {
		return err
	}
	x, err := scan(s.db.QueryRow(ctx, selection+" AND n.id=$2 AND n.mail_due IS NOT NULL", uid, id))
	if err != nil {
		return err
	}
	s.protect(ctx, uid, &x)
	p, err := s.preferences(ctx, uid)
	if err != nil {
		return err
	}
	if p.Email[x.Kind] && (x.Path != "" || x.Kind == "removed" || x.Kind == "delete") {
		link := s.origin + x.Path
		text := x.Title + "\n" + x.Detail + "\n" + x.Created.UTC().Format("02.01.2006 15:04 UTC") + "\n" + link
		body := `<div style="font:16px sans-serif;max-width:540px;margin:auto"><strong>SharedSpace</strong><h2>` + x.Title + `</h2><p>` + html.EscapeString(x.Detail) + `</p><p>` + x.Created.UTC().Format("02.01.2006 15:04 UTC") + `</p><a href="` + html.EscapeString(link) + `">Открыть SharedSpace</a></div>`
		if err = s.mail.Send(ctx, email, "SharedSpace — "+x.Title, body, text); err != nil {
			return err
		}
	}
	_, err = s.db.Exec(ctx, "UPDATE notifications SET mail_due=NULL WHERE id=$1 AND attempts=$2", id, attempts)
	return err
}

const subscriptionNotices = `
WITH due AS (
 SELECT id, CASE WHEN expires_at<=now() THEN 3 WHEN expires_at<=now()+interval '24 hours' THEN 2 ELSE 1 END AS stage
 FROM subscriptions WHERE notice_stage<3 AND expires_at<=now()+interval '168 hours'
 FOR UPDATE SKIP LOCKED
), changed AS (
 UPDATE subscriptions s SET notice_stage=due.stage FROM due
 WHERE s.id=due.id AND s.notice_stage<due.stage RETURNING s.*
), expired AS (
 INSERT INTO subscription_events(subscription_id,event_type,previous_expires_at,new_expires_at)
 SELECT id,'expire',expires_at,expires_at FROM changed WHERE notice_stage=3
)
SELECT notify_user(user_id, CASE notice_stage WHEN 1 THEN 'premium_week' WHEN 2 THEN 'premium_day' ELSE 'premium_expired' END,NULL,NULL)
FROM changed`

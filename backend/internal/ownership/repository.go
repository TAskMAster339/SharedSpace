package ownership

import (
	"context"

	"github.com/jackc/pgx/v5"
	"sharedspace/internal/access"
	"sharedspace/internal/apperror"
)

const collect = `WITH RECURSIVE tree AS (
 SELECT * FROM directories WHERE id=$1 AND $2='directory'
 UNION ALL SELECT d.* FROM directories d JOIN tree t ON t.id=d.parent_id
), items AS (
 SELECT * FROM files WHERE (id=$1 AND $2='file') OR directory_id IN (SELECT id FROM tree)
)
SELECT coalesce((SELECT name FROM tree WHERE id=$1),(SELECT filename FROM items WHERE id=$1)),
 ARRAY(SELECT id FROM tree), ARRAY(SELECT id FROM items),
 coalesce((SELECT sum(size) FROM items),0),
 NOT EXISTS(SELECT FROM tree WHERE owner_id IS DISTINCT FROM $3 OR deleted_at IS NOT NULL OR transfer_id IS NOT NULL
 OR type='root' OR is_music_root OR is_shared_music_root OR is_photo_root OR is_shared_photo_root OR is_video_root OR is_shared_video_root)
 AND NOT EXISTS(SELECT FROM items WHERE owner_id IS DISTINCT FROM $3 OR deleted_at IS NOT NULL OR transfer_id IS NOT NULL)
 AND NOT EXISTS(SELECT FROM document_edit_sessions WHERE closed_at IS NULL AND file_id IN (SELECT id FROM items))`

func create(ctx context.Context, tx pgx.Tx, uid string, q Request, hash string) error {
	var name *string
	var dirs, files []string
	var size int64
	var valid bool
	if err := tx.QueryRow(ctx, collect, q.ID, q.Kind, uid).Scan(&name, &dirs, &files, &size, &valid); err != nil {
		return err
	}
	if name == nil || !valid {
		return apperror.Forbidden("Передать можно только свои объекты без активных правок, системных папок и содержимого корзины")
	}
	directory := q.ID
	action := access.ActionDeleteDir
	if q.Kind == "file" {
		action = access.ActionDelete
		if err := tx.QueryRow(ctx, "SELECT directory_id FROM files WHERE id=$1", q.ID).Scan(&directory); err != nil {
			return err
		}
	}
	permitted, err := access.NewChecker(tx, access.NewRepository()).Can(ctx, uid, directory, action)
	if err != nil {
		return err
	}
	if !permitted {
		return apperror.Forbidden("Нет прав на передачу из этой папки")
	}
	var id string
	if err := tx.QueryRow(ctx, `INSERT INTO ownership_transfers(sender,recipient,object_id,kind,label,bytes,file_count)
 SELECT s.id,r.id,$3,$4,$5,$6,$7 FROM users s,users r WHERE s.id=$1 AND r.id=$2 AND s.id<>r.id AND s.password_hash=$8 AND s.activated AND r.activated RETURNING id`, uid, q.Recipient, q.ID, q.Kind, *name, size, len(files), hash).Scan(&id); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, "UPDATE directories SET transfer_id=$1 WHERE id=ANY($2::uuid[])", id, dirs); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, "UPDATE files SET transfer_id=$1 WHERE id=ANY($2::uuid[])", id, files); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `SELECT notify_user($1,'transfer_in',$2,$3),notify_user($2,'transfer_out',$1,$3)`, q.Recipient, uid, id)
	return err
}

func resolve(ctx context.Context, tx pgx.Tx, uid string, q Request) error {
	var size int64
	var name, kind string
	if err := tx.QueryRow(ctx, `SELECT bytes,label,kind FROM ownership_transfers WHERE id=$1 AND expires_at>clock_timestamp() AND CASE WHEN $3='cancel' THEN sender ELSE recipient END=$2 FOR UPDATE`, q.ID, uid, q.Action).Scan(&size, &name, &kind); err != nil {
		return err
	}
	if q.Action == "accept" {
		var root string
		if err := tx.QueryRow(ctx, `SELECT d.id FROM directories d JOIN users u ON u.id=d.owner_id WHERE u.id=$1 AND u.activated AND d.type='root' AND d.deleted_at IS NULL FOR UPDATE OF u`, uid).Scan(&root); err != nil {
			return err
		}
		var fits, occupied bool
		if err := tx.QueryRow(ctx, `SELECT storage_quota-storage_used >= $2,
 EXISTS(SELECT FROM directories WHERE parent_id=$3 AND name=$4 AND deleted_at IS NULL AND $5='directory')
 OR EXISTS(SELECT FROM files WHERE directory_id=$3 AND filename=$4 AND deleted_at IS NULL AND $5='file')
 FROM effective_users WHERE id=$1`, uid, size, root, name, kind).Scan(&fits, &occupied); err != nil {
			return err
		}
		if !fits {
			return apperror.Conflict("Недостаточно места в хранилище")
		}
		if occupied {
			return apperror.Conflict("Освободите имя «" + name + "» в корне хранилища и повторите попытку")
		}
		for _, sql := range acceptStatements {
			if _, err := tx.Exec(ctx, sql, q.ID); err != nil {
				return err
			}
		}
	}
	_, err := tx.Exec(ctx, "DELETE FROM ownership_transfers WHERE id=$1", q.ID)
	return err
}

var acceptStatements = []string{
	`WITH gone AS (DELETE FROM share_links WHERE file_id IN (SELECT id FROM files WHERE transfer_id=$1)
 OR directory_id IN (SELECT id FROM directories WHERE transfer_id=$1) RETURNING created_by)
 UPDATE users u SET share_links_count=greatest(0,share_links_count-(SELECT count(*) FROM gone WHERE created_by=u.id)) WHERE id IN (SELECT created_by FROM gone)`,
	`WITH gone AS (DELETE FROM shared_directories WHERE directory_id IN (SELECT id FROM directories WHERE transfer_id=$1) RETURNING owner_id)
 UPDATE users u SET shared_dirs_count=greatest(0,shared_dirs_count-(SELECT count(*) FROM gone WHERE owner_id=u.id)) WHERE id IN (SELECT owner_id FROM gone)`,
	`DELETE FROM media_rooms WHERE directory IN (SELECT id FROM directories WHERE transfer_id=$1)`,
	`DELETE FROM favorite_files WHERE file_id IN (SELECT id FROM files WHERE transfer_id=$1)`,
	`DELETE FROM dashboard_pins WHERE directory IN (SELECT id FROM directories WHERE transfer_id=$1)`,
	`WITH RECURSIVE ancestors AS (
 SELECT d.id,d.parent_id FROM directories d JOIN ownership_transfers t ON t.id=$1 AND d.id=coalesce(
 (SELECT parent_id FROM directories WHERE id=t.object_id),(SELECT directory_id FROM files WHERE id=t.object_id))
 UNION ALL SELECT d.id,d.parent_id FROM directories d JOIN ancestors a ON d.id=a.parent_id)
 UPDATE directories SET files_count=greatest(0,files_count-t.file_count) FROM ownership_transfers t WHERE t.id=$1 AND directories.id IN (SELECT id FROM ancestors)`,
	`UPDATE directories d SET files_count=files_count+t.file_count FROM ownership_transfers t WHERE t.id=$1 AND d.owner_id=t.recipient AND d.type='root'`,
	`UPDATE users u SET storage_used=greatest(0,storage_used+CASE WHEN u.id=t.sender THEN -t.bytes ELSE t.bytes END)
 FROM ownership_transfers t WHERE t.id=$1 AND u.id IN(t.sender,t.recipient)`,
	`UPDATE directories d SET owner_id=t.recipient,transfer_id=NULL,parent_id=CASE WHEN d.id=t.object_id THEN root.id ELSE d.parent_id END
 FROM ownership_transfers t JOIN directories root ON root.owner_id=t.recipient AND root.type='root' WHERE d.transfer_id=t.id AND t.id=$1`,
	`UPDATE files f SET owner_id=t.recipient,transfer_id=NULL,directory_id=CASE WHEN f.id=t.object_id THEN root.id ELSE f.directory_id END
 FROM ownership_transfers t JOIN directories root ON root.owner_id=t.recipient AND root.type='root' WHERE f.transfer_id=t.id AND t.id=$1`,
}

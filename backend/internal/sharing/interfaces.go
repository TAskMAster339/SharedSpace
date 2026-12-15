package sharing

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type ServiceInterface interface {
	CreateMusicDirectory(context.Context, string, string) (MusicDirectoryResponse, error)
	CreatePhotoDirectory(context.Context, string, string) (MusicDirectoryResponse, error)
	CreateVideoDirectory(context.Context, string, string) (MusicDirectoryResponse, error)
	GetSharedWithMe(context.Context, string, int) ([]SharedDirectoryResponse, error)
	GetSharedWithMeStats(context.Context, string) ([]SharedDirectoryWithStatsResponse, error)
	GetMembers(context.Context, string, string, int) ([]MemberResponse, error)
	Invite(context.Context, string, string, string) (*InvitationResponse, error)
	GetMyInvitations(context.Context, string, int, string) (*InvitationsListResponse, error)
	AcceptInvitation(context.Context, string, string) error
	DeclineInvitation(context.Context, string, string) error
	RemoveInvitation(context.Context, string, string) error
	ChangeRole(context.Context, string, string, string, string) (*MemberResponse, error)
	RemoveMember(context.Context, string, string, string) error
	GetUserSharedDirectories(context.Context, string, int) ([]SharedDirectoryResponse, error)
}

type RepositoryInterface interface {
	CreateMusicDirectory(context.Context, dbTX, string) (MusicDirectoryResponse, error)
	CreatePhotoDirectory(context.Context, dbTX, string) (MusicDirectoryResponse, error)
	CreateVideoDirectory(context.Context, dbTX, string) (MusicDirectoryResponse, error)
	CreateShared(ctx context.Context, tx interface {
		Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
		QueryRow(context.Context, string, ...any) pgx.Row
	}, directoryID, ownerID string) error
	FindByMember(ctx context.Context, db dbTX, userID string, limit int) ([]sharedDirectoryRecord, error)
	FindByMemberWithStats(ctx context.Context, db dbTX, userID string) ([]sharedDirectoryWithStatsRecord, error)
	FindMembers(ctx context.Context, db dbTX, sharedDirID string, limit int) ([]memberRecord, error)
	FindByID(ctx context.Context, db dbTX, id string) (sharedDirectoryRecord, error)
	FindByDirectoryID(ctx context.Context, db interface {
		QueryRow(context.Context, string, ...any) pgx.Row
	}, directoryID string) (bool, error)
	FindUserByUsername(ctx context.Context, db dbTX, username string) (string, error)
	IsMember(ctx context.Context, db dbTX, sharedDirID, userID string) (bool, error)
	CreateInvitation(ctx context.Context, db dbTX, sharedDirID, invitedUserID, invitedByUserID, role string) (invitationRecord, error)
	FindInvitationsByUser(ctx context.Context, db dbTX, userID string, statuses ...string) ([]invitationRecord, error)
	FindInvitationsByUserPaginated(ctx context.Context, db dbTX, userID string, limit int, cursorTime string, cursorID string) ([]invitationRecord, bool, string, error)
	FindInvitationByID(ctx context.Context, db dbTX, id string) (invitationRecord, error)
	UpdateInvitationStatus(ctx context.Context, db dbTX, id, status string) error
	AddMember(ctx context.Context, db dbTX, sharedDirID, userID, role string) error
	FindMember(ctx context.Context, db dbTX, sharedDirID, userID string) (memberRecord, error)
	UpdateMemberRole(ctx context.Context, db dbTX, sharedDirID, userID, role string) error
	RemoveMember(ctx context.Context, db dbTX, sharedDirID, userID string) error
	GetUserSharedDirectories(ctx context.Context, db dbTX, userID string, limit int) ([]SharedDirectoryResponse, error)
}

type dbTX interface {
	QueryRow(context.Context, string, ...any) pgx.Row
	Query(context.Context, string, ...any) (pgx.Rows, error)
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}

type beginTxFunc func(context.Context, pgx.TxOptions) (transaction, error)

type transaction interface {
	dbTX
	Commit(context.Context) error
	Rollback(context.Context) error
}

type txWrapper struct{ pgx.Tx }

package admin

import (
	"encoding/json"
	"time"

	"sharedspace/internal/access"
)

type AccountSettings struct {
	Username        string             `json:"username"`
	FirstName       *string            `json:"first_name"`
	SecondName      *string            `json:"second_name"`
	Email           string             `json:"email"`
	Role            access.AccountRole `json:"role" enums:"common,premium,admin"`
	Activated       bool               `json:"activated"`
	StorageQuota    int64              `json:"storage_quota,string" swaggertype:"string"`
	ShareLinksQuota int32              `json:"share_links_quota"`
	SharedDirsQuota int32              `json:"shared_dirs_quota"`
}

type Account struct {
	EffectiveRole  access.AccountRole `json:"effective_role"`
	EffectiveQuota int64              `json:"effective_quota,string" swaggertype:"string"`
	AccountSettings
	ID              string    `json:"id"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
	StorageUsed     int64     `json:"storage_used,string" swaggertype:"string"`
	ShareLinksCount int32     `json:"share_links_count"`
	SharedDirsCount int32     `json:"shared_dirs_count"`
}

type AccountUpdate struct {
	Before    AccountSettings `json:"before"`
	After     AccountSettings `json:"after"`
	Confirmed bool            `json:"confirmed"`
}

type Page[T any] struct {
	Items   []T  `json:"items"`
	HasMore bool `json:"has_more"`
}

type StorageLeader struct {
	ID          string `json:"id"`
	Username    string `json:"username"`
	StorageUsed int64  `json:"storage_used,string" swaggertype:"string"`
}

type Overview struct {
	Active                   int64                          `json:"active"`
	Files                    int64                          `json:"files"`
	Unread                   int64                          `json:"unread"`
	Activity                 []DailyActivity                `json:"activity"`
	Users                    int64                          `json:"users"`
	StorageUsed              string                         `json:"storage_used"`
	AverageStorageUsed       string                         `json:"average_storage_used"`
	ShareLinks               int64                          `json:"share_links"`
	AverageShareLinks        float64                        `json:"average_share_links"`
	SharedDirectories        int64                          `json:"shared_directories"`
	AverageSharedDirectories float64                        `json:"average_shared_directories"`
	Roles                    map[access.AccountRole]int64   `json:"roles" swaggertype:"object,integer"`
	RolePercentages          map[access.AccountRole]float64 `json:"role_percentages" swaggertype:"object,number"`
	StorageLeaders           []StorageLeader                `json:"storage_leaders"`
}

type Breadcrumb struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type Entry struct {
	ID            string    `json:"id"`
	Name          string    `json:"name"`
	Kind          string    `json:"kind" enums:"directory,file"`
	OwnerID       string    `json:"owner_id"`
	OwnerUsername string    `json:"owner_username"`
	UpdatedAt     time.Time `json:"updated_at"`
	Size          int64     `json:"size,string" swaggertype:"string"`
	MIMEType      string    `json:"mime_type,omitempty"`
	DirectoryID   string    `json:"directory_id"`
	Location      string    `json:"location"`
}

type Contents struct {
	Page[Entry]
	Path []Breadcrumb `json:"path"`
}

type FileRemoval struct {
	DirectoryID string    `json:"directory_id"`
	UpdatedAt   time.Time `json:"updated_at"`
	Reason      string    `json:"reason"`
	Confirmed   bool      `json:"confirmed"`
}

type AuditEvent struct {
	ID            string          `json:"id"`
	ActorID       string          `json:"actor_id"`
	ActorUsername string          `json:"actor_username"`
	Action        string          `json:"action"`
	TargetID      string          `json:"target_id"`
	Details       json.RawMessage `json:"details" swaggertype:"object"`
	CreatedAt     time.Time       `json:"created_at"`
}
type DailyActivity struct {
	Day           string `json:"day"`
	Registrations int    `json:"registrations"`
	Uploads       int    `json:"uploads"`
}

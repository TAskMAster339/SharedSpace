package sharelinks

import "time"

type CreateShareLinkRequest struct {
	AccessType string  `json:"access_type"`
	ExpiresAt  *string `json:"expires_at"`
	Password   string  `json:"password"`
}

type UpdateShareLinkRequest struct {
	AccessType *string `json:"access_type"`
	ExpiresAt  *string `json:"expires_at"`
	Password   *string `json:"password"`
}

type ShareLinkResponse struct {
	ID          string    `json:"id"`
	FileID      *string   `json:"file_id"`
	DirectoryID *string   `json:"directory_id"`
	Token       string    `json:"token"`
	AccessType  string    `json:"access_type"`
	CreatedBy   string    `json:"created_by"`
	ExpiresAt   *string   `json:"expires_at"`
	HasPassword bool      `json:"has_password"`
	IsActive    bool      `json:"is_active"`
	CreatedAt   time.Time `json:"created_at"`
}

type FileContentResponse struct {
	PreviewURL       string    `json:"-"`
	DirectoryPurpose string    `json:"directory_purpose"`
	CoverURL         string    `json:"cover_url,omitempty"`
	URL              string    `json:"url"`
	FileID           string    `json:"file_id"`
	Filename         string    `json:"filename"`
	Extension        string    `json:"extension"`
	MimeType         string    `json:"mime_type"`
	Size             int64     `json:"size"`
	OwnerUsername    string    `json:"owner_username"`
	CreatedAt        time.Time `json:"created_at"`
}

type DirectoryFileItem struct {
	UpdatedAt time.Time `json:"updated_at"`
	CoverURL  string    `json:"cover_url,omitempty"`
	ID        string    `json:"id"`
	Filename  string    `json:"filename"`
	Extension string    `json:"extension"`
	MimeType  string    `json:"mime_type"`
	Size      int64     `json:"size"`
	URL       string    `json:"url"`
	CreatedAt time.Time `json:"created_at"`
}

type DirectoryContentResponse struct {
	CoverURL        string              `json:"cover_url,omitempty"`
	Purpose         string              `json:"purpose"`
	ID              string              `json:"id"`
	Name            string              `json:"name"`
	Token           string              `json:"token"`
	Subdirectories  []DirectorySubdir   `json:"subdirectories"`
	Files           []DirectoryFileItem `json:"files"`
	OwnerUsername   string              `json:"owner_username"`
	NextDirsCursor  string              `json:"next_dirs_cursor,omitempty"`
	NextFilesCursor string              `json:"next_files_cursor,omitempty"`
}

type ResolveDirectoryParams struct {
	SortBy      string
	Order       string
	SubDirID    string
	DirsLimit   int
	DirsCursor  string
	FilesLimit  int
	FilesCursor string
}

type DirectorySubdir struct {
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
	CoverURL  string    `json:"cover_url,omitempty"`
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	SizeBytes int64     `json:"size_bytes"`
}

type shareLinkRecord struct {
	ID           string
	FileID       *string
	DirectoryID  *string
	Token        string
	AccessType   string
	CreatedBy    string
	ExpiresAt    *time.Time
	PasswordHash *string
	IsActive     bool
	CreatedAt    time.Time
}

type fileRecord struct {
	DirectoryPurpose string
	PreviewKey       string
	ID               string
	DirectoryID      string
	OwnerID          string
	ObjectKey        string
	Filename         string
	Extension        string
	MimeType         string
	Size             int64
	CreatedAt        time.Time
}

type directoryRecord struct {
	CoverKey    string
	Purpose     string
	IsMusicRoot bool
	ID          string
	Name        string
	OwnerID     string
}

type dirFileRecord struct {
	UpdatedAt time.Time
	SortKey   string
	CoverKey  string
	ID        string
	Filename  string
	Extension string
	MimeType  string
	Size      int64
	ObjectKey string
	CreatedAt time.Time
}

type dirSubdirRecord struct {
	CreatedAt time.Time
	UpdatedAt time.Time
	SortKey   string
	CoverKey  string
	ID        string
	Name      string
	SizeBytes int64
}

type sitemapEntry struct {
	Token       string
	IsDirectory bool
	CreatedAt   time.Time
}

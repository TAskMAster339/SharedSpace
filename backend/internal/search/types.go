package search

import "time"

type Params struct {
	Query             string
	Type              string
	Limit             int
	FilesCursor       string
	DirectoriesCursor string
	UsersCursor       string
}
type Item struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	ParentID   string    `json:"parent_id,omitempty"`
	ParentName string    `json:"parent_name,omitempty"`
	Size       int64     `json:"size"`
	MimeType   string    `json:"mime_type,omitempty"`
	Extension  string    `json:"extension,omitempty"`
	Username   string    `json:"username,omitempty"`
	FirstName  string    `json:"first_name,omitempty"`
	SecondName string    `json:"second_name,omitempty"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
	Key        string    `json:"-"`
}
type Page struct {
	Items      []Item `json:"items"`
	NextCursor string `json:"next_cursor,omitempty"`
}
type Response struct {
	Query       string `json:"query"`
	Type        string `json:"type"`
	Files       Page   `json:"files"`
	Directories Page   `json:"directories"`
	Users       Page   `json:"users"`
}

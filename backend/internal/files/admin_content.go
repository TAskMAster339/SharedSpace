package files

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"sharedspace/internal/apperror"
)

type ModerationContent struct {
	URL      string `json:"url"`
	Filename string `json:"filename"`
	MIMEType string `json:"mime_type"`
	Size     int64  `json:"size,string" swaggertype:"string"`
}

func (s *Service) ContentForModeration(ctx context.Context, tx pgx.Tx, directoryID, fileID string) (ModerationContent, error) {
	file, err := s.repo.FindByIDAnyState(ctx, tx, fileID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ModerationContent{}, apperror.NotFound("файл не найден в этой папке")
	}
	if err != nil {
		return ModerationContent{}, apperror.WrapInternal("поиск файла для просмотра", err)
	}
	if file.DeletedAt != nil || file.DirectoryID != directoryID {
		return ModerationContent{}, apperror.NotFound("файл не найден в этой папке")
	}
	safeName := strings.NewReplacer("\r", "", "\n", "", `"`, "", `\`, "").Replace(file.Filename)
	if safeName == "" {
		safeName = "file"
	}
	url, err := s.storage.PresignedDownloadURL(ctx, file.ObjectKey, 5*time.Minute, safeName)
	if err != nil {
		return ModerationContent{}, apperror.WrapInternal("получение ссылки для просмотра", err)
	}
	return ModerationContent{URL: url, Filename: file.Filename, MIMEType: file.MimeType, Size: file.Size}, nil
}

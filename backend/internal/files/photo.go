package files

import (
	"context"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"

	"sharedspace/internal/apperror"

	_ "golang.org/x/image/webp"
)

func inspectPhoto(input io.Reader) (string, error) {
	_, format, err := image.DecodeConfig(input)
	if err != nil {
		return "", apperror.Validation("фото-папка принимает изображения JPEG, PNG, GIF и WebP")
	}
	switch format {
	case "jpeg", "png", "gif", "webp":
		return "image/" + format, nil
	default:
		return "", apperror.Validation("фото-папка принимает изображения JPEG, PNG, GIF и WebP")
	}
}

func (s *Service) inspectStoredPhoto(ctx context.Context, key string) (string, error) {
	input, err := s.storage.Get(ctx, key)
	if err != nil {
		return "", apperror.WrapInternal("открытие изображения", err)
	}
	defer input.Close()
	return inspectPhoto(input)
}

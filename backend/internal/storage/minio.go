package storage

import (
	"context"
	"fmt"
	"io"
	"net/url"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

type Storage struct {
	client         *minio.Client
	bucket         string
	publicEndpoint string
	useSSL         bool
	publicUseSSL   bool
}

func New(ctx context.Context, endpoint, accessKey, secretKey, bucket, publicEndpoint string, useSSL bool, publicUseSSL bool, region string) (*Storage, error) {
	client, err := minio.New(endpoint, &minio.Options{
		Creds:  credentials.NewStaticV4(accessKey, secretKey, ""),
		Secure: useSSL,
		Region: region,
	})
	if err != nil {
		return nil, fmt.Errorf("minio client: %w", err)
	}

	exists, err := client.BucketExists(ctx, bucket)
	if err != nil {
		return nil, fmt.Errorf("check bucket: %w", err)
	}
	if !exists {
		if err := client.MakeBucket(ctx, bucket, minio.MakeBucketOptions{}); err != nil {
			return nil, fmt.Errorf("create bucket: %w", err)
		}
	}

	return &Storage{client: client, bucket: bucket, publicEndpoint: publicEndpoint, useSSL: useSSL, publicUseSSL: publicUseSSL}, nil
}

func (s *Storage) Upload(ctx context.Context, objectKey string, r io.Reader, size int64, contentType string) error {
	_, err := s.client.PutObject(ctx, s.bucket, objectKey, r, size, minio.PutObjectOptions{
		ContentType: contentType,
	})
	if err != nil {
		return fmt.Errorf("upload %s: %w", objectKey, err)
	}
	return nil
}

func (s *Storage) Get(ctx context.Context, objectKey string) (io.ReadCloser, error) {
	if _, err := s.client.StatObject(ctx, s.bucket, objectKey, minio.StatObjectOptions{}); err != nil {
		return nil, fmt.Errorf("get %s: %w", objectKey, err)
	}
	obj, err := s.client.GetObject(ctx, s.bucket, objectKey, minio.GetObjectOptions{})
	if err != nil {
		return nil, fmt.Errorf("get %s: %w", objectKey, err)
	}
	return obj, nil
}

func (s *Storage) PresignedGetURL(ctx context.Context, objectKey string, expiry time.Duration) (string, error) {
	u, err := s.client.PresignedGetObject(ctx, s.bucket, objectKey, expiry, url.Values{})
	if err != nil {
		return "", fmt.Errorf("presign %s: %w", objectKey, err)
	}

	u.Host = s.publicEndpoint
	if s.publicUseSSL {
		u.Scheme = "https"
	} else {
		u.Scheme = "http"
	}

	return u.String(), nil
}

func (s *Storage) Delete(ctx context.Context, objectKey string) error {
	if err := s.client.RemoveObject(ctx, s.bucket, objectKey, minio.RemoveObjectOptions{}); err != nil {
		return fmt.Errorf("delete %s: %w", objectKey, err)
	}
	return nil
}

func (s *Storage) PresignedDownloadURL(ctx context.Context, objectKey string, expiry time.Duration, filename string) (string, error) {
	reqParams := url.Values{}
	if filename != "" {
		reqParams.Set("response-content-disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	}
	u, err := s.client.PresignedGetObject(ctx, s.bucket, objectKey, expiry, reqParams)
	if err != nil {
		return "", fmt.Errorf("presign %s: %w", objectKey, err)
	}
	u.Host = s.publicEndpoint
	if s.publicUseSSL {
		u.Scheme = "https"
	} else {
		u.Scheme = "http"
	}
	return u.String(), nil
}

func (s *Storage) ListObjects(ctx context.Context, prefix string, olderThan time.Time) ([]string, error) {
	var keys []string
	for obj := range s.client.ListObjects(ctx, s.bucket, minio.ListObjectsOptions{
		Prefix:    prefix,
		Recursive: true,
	}) {
		if obj.Err != nil {
			return nil, fmt.Errorf("list objects: %w", obj.Err)
		}
		if obj.LastModified.Before(olderThan) {
			keys = append(keys, obj.Key)
		}
	}
	return keys, nil
}

// ListOldObjectPage returns eligible keys and the last key scanned, including
// keys too recent for deletion. An empty cursor means the scan reached the end.
func (s *Storage) ListOldObjectPage(ctx context.Context, prefix, after string, olderThan time.Time, limit int) ([]string, string, error) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	keys := make([]string, 0, limit)
	var last string
	count := 0
	for obj := range s.client.ListObjectsIter(ctx, s.bucket, minio.ListObjectsOptions{
		Prefix: prefix, Recursive: true, StartAfter: after, MaxKeys: limit,
	}) {
		if obj.Err != nil {
			return nil, "", obj.Err
		}
		last = obj.Key
		if obj.LastModified.Before(olderThan) {
			keys = append(keys, obj.Key)
		}
		count++
		if count == limit {
			break
		}
	}
	return keys, last, ctx.Err()
}

func (s *Storage) Copy(ctx context.Context, source, destination string) error {
	_, err := s.client.CopyObject(ctx,
		minio.CopyDestOptions{Bucket: s.bucket, Object: destination},
		minio.CopySrcOptions{Bucket: s.bucket, Object: source},
	)
	if err != nil {
		return fmt.Errorf("copy %s: %w", source, err)
	}
	return nil
}

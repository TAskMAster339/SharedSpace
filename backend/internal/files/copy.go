package files

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"sharedspace/internal/access"
	"sharedspace/internal/apperror"
	"sharedspace/internal/database"
)

type CopyRequest struct {
	FileID      string `json:"file_id,omitempty"`
	ShareToken  string `json:"share_token,omitempty"`
	DirectoryID string `json:"directory_id,omitempty"`
}

type CopyResponse struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Kind string `json:"kind"`
}

func (s *Service) Copy(ctx context.Context, userID string, req CopyRequest, password string) (CopyResponse, error) {
	if req.ShareToken == "" && (req.FileID == "" || req.DirectoryID != "") ||
		req.FileID != "" && req.DirectoryID != "" {
		return CopyResponse{}, apperror.Validation("укажите источник копирования")
	}
	for _, id := range []string{req.FileID, req.DirectoryID} {
		if id != "" {
			if _, err := uuid.Parse(id); err != nil {
				return CopyResponse{}, apperror.Validation("некорректный идентификатор источника")
			}
		}
	}
	var accessibleDirectory string
	if req.ShareToken == "" {
		file, err := s.repo.FindByID(ctx, s.db, req.FileID)
		if errors.Is(err, pgx.ErrNoRows) {
			return CopyResponse{}, apperror.NotFound("файл не найден")
		}
		if err != nil {
			return CopyResponse{}, apperror.WrapInternal("поиск исходного файла", err)
		}
		allowed, err := s.accessChecker.Can(ctx, userID, file.DirectoryID, access.ActionDownload)
		if err != nil {
			return CopyResponse{}, err
		}
		if !allowed {
			return CopyResponse{}, apperror.Forbidden("доступ к файлу запрещён")
		}
		accessibleDirectory = file.DirectoryID
	}
	tx, err := s.beginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return CopyResponse{}, apperror.WrapInternal("начало копирования", err)
	}
	defer tx.Rollback(ctx)
	if err := database.LockDirectoryContents(ctx, tx); err != nil {
		return CopyResponse{}, apperror.WrapInternal("блокировка дерева директорий", err)
	}

	directories, sources, err := s.copySources(ctx, tx, accessibleDirectory, req, password)
	if err != nil {
		return CopyResponse{}, err
	}
	used, quota, err := s.repo.GetUserStorage(ctx, tx, userID)
	if err != nil {
		return CopyResponse{}, apperror.WrapInternal("получение данных о хранилище", err)
	}
	var total int64
	for _, file := range sources {
		if file.Size > quota-used-total {
			return CopyResponse{}, apperror.Validation("превышен лимит хранилища")
		}
		total += file.Size
	}
	purpose := "general"
	if len(directories) > 0 {
		purpose = directories[0].purpose
	}
	destinationID, err := personalRootForCopy(ctx, tx, userID, purpose)
	if err != nil {
		return CopyResponse{}, err
	}

	var objectKeys []string
	committed := false
	defer func() {
		if !committed {
			s.cleanupObjects(objectKeys)
		}
	}()
	copyObject := func(source, destination string) error {
		objectKeys = append(objectKeys, destination)
		if err := s.storage.Copy(ctx, source, destination); err != nil {
			return apperror.WrapInternal("копирование объекта", err)
		}
		return nil
	}

	var result CopyResponse
	copiedDirectories := make(map[string]string, len(directories))
	for i, dir := range directories {
		parent := destinationID
		if i > 0 {
			parent = copiedDirectories[dir.parent]
		}
		copied, err := insertCopiedDirectory(ctx, tx, userID, parent, dir)
		if err != nil {
			return CopyResponse{}, err
		}
		if i == 0 {
			result = copied
		}
		copiedDirectories[dir.id] = copied.ID
		if dir.coverOriginal != "" {
			prefix := previewPrefix + "playlist-" + uuid.NewString()
			original, preview := prefix+"-original", prefix+".jpg"
			if err := copyObject(dir.coverOriginal, original); err != nil {
				return CopyResponse{}, err
			}
			if err := copyObject(dir.coverPreview, preview); err != nil {
				return CopyResponse{}, err
			}
			if err := saveCopiedDirectoryCover(ctx, tx, copied.ID, original, preview); err != nil {
				return CopyResponse{}, err
			}
		}
	}

	counts := make(map[string]int)
	for _, source := range sources {
		destination := copiedDirectories[source.DirectoryID]
		if len(directories) == 0 {
			destination = destinationID
		}
		name := source.Filename
		if len(directories) == 0 {
			name, _, err = s.availableFilename(ctx, tx, destinationID, name, "", 1, true)
			if err != nil {
				return CopyResponse{}, err
			}
		}
		key := uuid.NewString()
		if err := copyObject(source.ObjectKey, key); err != nil {
			return CopyResponse{}, err
		}
		saved, err := s.repo.Save(ctx, tx, fileRecord{
			DirectoryID: destination, OwnerID: userID, Filename: name, Extension: source.Extension,
			MimeType: source.MimeType, Size: source.Size, ObjectKey: key,
		})
		if err != nil {
			return CopyResponse{}, apperror.WrapInternal("сохранение копии файла", err)
		}
		previewKey := previewPrefix + uuid.NewString() + ".jpg"
		originalPreviewKey, err := registerCopiedPreview(ctx, tx, source, saved, previewKey)
		if err != nil {
			return CopyResponse{}, err
		}
		if originalPreviewKey != "" {
			if err := copyObject(originalPreviewKey, previewKey); err != nil {
				return CopyResponse{}, err
			}
		}
		counts[destination]++
		if len(directories) == 0 {
			result = CopyResponse{ID: saved.ID, Name: saved.Filename, Kind: "file"}
		}
	}
	for directoryID, count := range counts {
		if err := s.repo.IncrementFilesCount(ctx, tx, directoryID, count); err != nil {
			return CopyResponse{}, apperror.WrapInternal("обновление счётчика файлов", err)
		}
	}
	if err := s.repo.AddUserStorageUsed(ctx, tx, userID, total); err != nil {
		return CopyResponse{}, apperror.WrapInternal("обновление использованного объёма", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return CopyResponse{}, apperror.WrapInternal("сохранение копии", err)
	}
	committed = true
	return result, nil
}

func (s *Service) copySources(ctx context.Context, tx dbTX, accessibleDirectory string, req CopyRequest, password string) ([]copyDirectory, []fileRecord, error) {
	fileID := req.FileID
	var directoryID string
	if req.ShareToken != "" {
		linkedFile, linkedDirectory, err := s.shareLinkRepo.CopySource(ctx, tx, req.ShareToken, password)
		if err != nil {
			return nil, nil, err
		}
		if linkedFile == "" && linkedDirectory == "" {
			return nil, nil, apperror.NotFound("источник ссылки не найден")
		}
		if linkedFile != "" {
			if req.DirectoryID != "" || req.FileID != "" {
				return nil, nil, apperror.Validation("ссылка уже указывает на файл")
			}
			fileID = linkedFile
		} else {
			directoryID = linkedDirectory
		}
	}
	if fileID != "" {
		file, err := s.repo.FindByID(ctx, tx, fileID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil, apperror.NotFound("файл не найден")
		}
		if err != nil {
			return nil, nil, apperror.WrapInternal("поиск исходного файла", err)
		}
		var allowed bool
		if req.ShareToken == "" {
			allowed = file.DirectoryID == accessibleDirectory
		} else if directoryID != "" {
			allowed, err = s.shareLinkRepo.IsSubdirectory(ctx, tx, directoryID, file.DirectoryID)
		} else {
			allowed = true
		}
		if err != nil {
			return nil, nil, apperror.WrapInternal("проверка доступа к файлу", err)
		}
		if !allowed {
			return nil, nil, apperror.Forbidden("доступ к файлу запрещён")
		}
		return nil, []fileRecord{file}, nil
	}
	if req.DirectoryID != "" {
		allowed, err := s.shareLinkRepo.IsSubdirectory(ctx, tx, directoryID, req.DirectoryID)
		if err != nil {
			return nil, nil, apperror.WrapInternal("проверка доступа к папке", err)
		}
		if !allowed {
			return nil, nil, apperror.Forbidden("доступ к папке запрещён")
		}
		directoryID = req.DirectoryID
	}
	return loadCopyTree(ctx, tx, directoryID)
}

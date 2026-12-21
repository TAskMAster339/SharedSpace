package admin

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"sharedspace/internal/apperror"
	"sharedspace/internal/auth"
	"sharedspace/internal/files"
	"sharedspace/internal/middleware"
)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

func (h *Handler) Mount(r chi.Router) {
	r.Use(h.requireAdmin)
	r.Get("/users/{userID}/subscription", middleware.AppError(h.subscriptionHistory))
	r.Post("/users/{userID}/subscription", middleware.AppError(h.changeSubscription))
	r.Patch("/plans/premium", middleware.AppError(h.price))
	r.Get("/feedback", middleware.AppError(h.inbox))
	r.Patch("/feedback/{id}", middleware.AppError(h.changeStatus))
	r.Post("/feedback/{id}/replies", middleware.AppError(h.reply))
	r.Post("/feedback/templates", middleware.AppError(h.saveTemplate))
	r.Get("/session", middleware.AppError(h.session))
	r.Get("/overview", middleware.AppError(h.overview))
	r.Get("/users", middleware.AppError(h.accounts))
	r.Patch("/users/{userID}", middleware.AppError(h.updateAccount))
	r.Get("/users/{userID}/contents", middleware.AppError(h.contents))
	r.Get("/users/{userID}/files/{fileID}/content", middleware.AppError(h.fileContent))
	r.Delete("/users/{userID}/files/{fileID}", middleware.AppError(h.deleteFile))
	r.Get("/audit", middleware.AppError(h.audit))
}

func (h *Handler) requireAdmin(next http.Handler) http.Handler {
	return middleware.AppError(func(w http.ResponseWriter, r *http.Request) error {
		w.Header().Set("Cache-Control", "no-store")
		claims, ok := auth.ClaimsFromCtx(r.Context())
		if !ok {
			return apperror.Unauthorized("требуется авторизация")
		}
		if _, err := uuid.Parse(claims.UserID); err != nil {
			return apperror.Unauthorized("некорректный access токен")
		}
		if _, err := activeAdmin(r.Context(), h.service.db, claims.UserID); err != nil {
			return err
		}
		next.ServeHTTP(w, r)
		return nil
	})
}

// @Summary Проверить доступ к панели администратора
// @Tags admin
// @Security BearerAuth
// @Success 204
// @Failure 401 {object} apperror.Response
// @Failure 403 {object} apperror.Response
// @Router /api/v1/admin/session [get]
func (h *Handler) session(w http.ResponseWriter, _ *http.Request) error {
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// @Summary Получить сводку по хранилищу
// @Tags admin
// @Security BearerAuth
// @Produce json
// @Success 200 {object} Overview
// @Failure 403 {object} apperror.Response
// @Router /api/v1/admin/overview [get]
func (h *Handler) overview(w http.ResponseWriter, r *http.Request) error {
	data, err := h.service.overview(r.Context())
	return respond(w, data, err)
}

// @Summary Найти аккаунты по логину, email или UUID
// @Tags admin
// @Security BearerAuth
// @Produce json
// @Param q query string false "Поиск"
// @Param page query int false "Номер страницы, начиная с 1"
// @Success 200 {object} Page[Account]
// @Failure 403 {object} apperror.Response
// @Param role query string false "role"
// @Param active query string false "active"
// @Param sort query string false "sort"
// @Router /api/v1/admin/users [get]
func (h *Handler) accounts(w http.ResponseWriter, r *http.Request) error {
	offset, err := pageOffset(r)
	if err != nil {
		return err
	}
	search := strings.TrimSpace(r.URL.Query().Get("q"))
	if len(search) > 1024 {
		return apperror.Validation("слишком длинный запрос поиска")
	}
	data, err := h.service.accounts(r.Context(), search, offset, r.URL.Query())
	return respond(w, data, err)
}

// @Summary Подтвердить и сохранить изменения аккаунта
// @Tags admin
// @Security BearerAuth
// @Accept json
// @Produce json
// @Param userID path string true "UUID пользователя"
// @Param request body AccountUpdate true "Значения до и после изменения"
// @Success 200 {object} Account
// @Failure 400 {object} apperror.Response
// @Failure 403 {object} apperror.Response
// @Failure 404 {object} apperror.Response
// @Failure 409 {object} apperror.Response
// @Router /api/v1/admin/users/{userID} [patch]
func (h *Handler) updateAccount(w http.ResponseWriter, r *http.Request) error {
	id, err := parseID(chi.URLParam(r, "userID"))
	if err != nil {
		return err
	}
	var request AccountUpdate
	if err := decode(w, r, &request); err != nil {
		return err
	}
	claims, _ := auth.ClaimsFromCtx(r.Context())
	account, err := h.service.updateAccount(r.Context(), claims.UserID, id, request)
	return respond(w, account, err)
}

// @Summary Просмотреть содержимое папки в хранилище пользователя
// @Tags admin
// @Security BearerAuth
// @Produce json
// @Param userID path string true "UUID владельца корневой директории"
// @Param directory_id query string false "UUID папки, по умолчанию корневая"
// @Param page query int false "Номер страницы, начиная с 1"
// @Success 200 {object} Contents
// @Failure 403 {object} apperror.Response
// @Failure 404 {object} apperror.Response
// @Param mode query string false "mode"
// @Param q query string false "q"
// @Param sort query string false "sort"
// @Router /api/v1/admin/users/{userID}/contents [get]
func (h *Handler) contents(w http.ResponseWriter, r *http.Request) error {
	id, err := parseID(chi.URLParam(r, "userID"))
	if err != nil {
		return err
	}
	directory, err := optionalID(r.URL.Query().Get("directory_id"))
	if err != nil {
		return err
	}
	offset, err := pageOffset(r)
	if err != nil {
		return err
	}
	data, err := h.service.contents(r.Context(), id, directory, offset, r.URL.Query())
	return respond(w, data, err)
}

// @Summary Получить ссылку на содержимое файла для модерации
// @Tags admin
// @Security BearerAuth
// @Produce json
// @Param userID path string true "UUID владельца корневой директории"
// @Param fileID path string true "UUID файла"
// @Param directory_id query string true "UUID папки"
// @Success 200 {object} files.ModerationContent
// @Failure 400 {object} apperror.Response
// @Failure 401 {object} apperror.Response
// @Failure 403 {object} apperror.Response
// @Failure 404 {object} apperror.Response
// @Param mode query string false "mode"
// @Router /api/v1/admin/users/{userID}/files/{fileID}/content [get]
func (h *Handler) fileContent(w http.ResponseWriter, r *http.Request) error {
	owner, err := parseID(chi.URLParam(r, "userID"))
	if err != nil {
		return err
	}
	fileID, err := parseID(chi.URLParam(r, "fileID"))
	if err != nil {
		return err
	}
	directory, err := parseID(r.URL.Query().Get("directory_id"))
	if err != nil {
		return err
	}
	var content files.ModerationContent
	content, err = h.service.fileContent(r.Context(), owner, directory, fileID, r.URL.Query().Get("mode"))
	return respond(w, content, err)
}

// @Summary Окончательно удалить файл по административному решению
// @Tags admin
// @Security BearerAuth
// @Accept json
// @Param userID path string true "UUID владельца корневой директории"
// @Param fileID path string true "UUID файла"
// @Param request body FileRemoval true "Папка, версия и причина удаления"
// @Success 204
// @Failure 400 {object} apperror.Response
// @Failure 403 {object} apperror.Response
// @Failure 404 {object} apperror.Response
// @Failure 409 {object} apperror.Response
// @Router /api/v1/admin/users/{userID}/files/{fileID} [delete]
func (h *Handler) deleteFile(w http.ResponseWriter, r *http.Request) error {
	userID, err := parseID(chi.URLParam(r, "userID"))
	if err != nil {
		return err
	}
	fileID, err := parseID(chi.URLParam(r, "fileID"))
	if err != nil {
		return err
	}
	var request FileRemoval
	if err := decode(w, r, &request); err != nil {
		return err
	}
	request.DirectoryID, err = parseID(request.DirectoryID)
	if err != nil {
		return err
	}
	claims, _ := auth.ClaimsFromCtx(r.Context())
	if err := h.service.deleteFile(r.Context(), claims.UserID, userID, fileID, request); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// @Summary Получить журнал административных действий
// @Tags admin
// @Security BearerAuth
// @Produce json
// @Param target_id query string false "UUID цели"
// @Param action query string false "Тип действия" Enums(account_update,file_delete,subscription,price)
// @Param page query int false "Номер страницы, начиная с 1"
// @Success 200 {object} Page[AuditEvent]
// @Failure 403 {object} apperror.Response
// @Router /api/v1/admin/audit [get]
func (h *Handler) audit(w http.ResponseWriter, r *http.Request) error {
	target, err := optionalID(r.URL.Query().Get("target_id"))
	if err != nil {
		return err
	}
	action := r.URL.Query().Get("action")
	switch action {
	case "", "account_update", "file_delete", "subscription", "price":
	default:
		return apperror.Validation("неизвестный тип действия")
	}
	offset, err := pageOffset(r)
	if err != nil {
		return err
	}
	data, err := h.service.audit(r.Context(), action, target, offset)
	return respond(w, data, err)
}

func pageOffset(r *http.Request) (int, error) {
	raw := r.URL.Query().Get("page")
	if raw == "" {
		return 0, nil
	}
	page, err := strconv.ParseInt(raw, 10, 32)
	if err != nil || page < 1 {
		return 0, apperror.Validation("некорректный номер страницы")
	}
	return int(page-1) * pageSize, nil
}

func optionalID(value string) (string, error) {
	if value == "" {
		return "", nil
	}
	return parseID(value)
}

func parseID(value string) (string, error) {
	id, err := uuid.Parse(value)
	if err != nil {
		return "", apperror.Validation("некорректный UUID")
	}
	return id.String(), nil
}

func decode(w http.ResponseWriter, r *http.Request, dst any) error {
	body := http.MaxBytesReader(w, r.Body, 16<<10)
	defer body.Close()
	d := json.NewDecoder(body)
	d.DisallowUnknownFields()
	if err := d.Decode(dst); err != nil {
		return apperror.Validation("некорректное тело запроса")
	}
	if err := d.Decode(new(any)); !errors.Is(err, io.EOF) {
		return apperror.Validation("некорректное тело запроса")
	}
	return nil
}

func respond(w http.ResponseWriter, body any, err error) error {
	if err != nil {
		return err
	}
	w.Header().Set("Content-Type", "application/json")
	return json.NewEncoder(w).Encode(body)
}

package server

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"sharedspace/internal/admin"
	"sharedspace/internal/auth"
	"sharedspace/internal/dirs"
	"sharedspace/internal/favorites"
	"sharedspace/internal/files"
	"sharedspace/internal/middleware"
	"sharedspace/internal/mylinks"
	"sharedspace/internal/notifications"
	"sharedspace/internal/search"
	"sharedspace/internal/sharelinks"
	"sharedspace/internal/sharing"
	"sharedspace/internal/swagger"
	"sharedspace/internal/trash"
	"sharedspace/internal/users"
)

type HealthResponse struct {
	Status string `json:"status"`
}

func healthHandler(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(HealthResponse{Status: "ok"})
}

// NewRouter wires every HTTP route. The rateLimiter applies to the public
// auth endpoints that are vulnerable to abuse (forgot-password,
// resend-verification). Pass nil to disable rate limiting.
func NewRouter(authHandler *auth.Handler, authService auth.AuthService, usersHandler *users.Handler, dirsHandler *dirs.Handler, filesHandler *files.Handler, sharingHandler *sharing.Handler, favoritesHandler *favorites.Handler, trashHandler *trash.Handler, shareLinksHandler *sharelinks.Handler, mylinksHandler *mylinks.Handler, documentHandler *files.DocumentHandler, adminHandler *admin.Handler, inbox *notifications.Service, searchHandlers ...*search.Handler) http.Handler {
	r := chi.NewRouter()

	r.Use(middleware.Recover)
	r.Use(middleware.Logger)
	r.Use(middleware.CORS)

	r.Get("/health", healthHandler)
	swagger.Mount(r)

	// In-memory rate limiter for abuse-prone public auth endpoints.
	// 1 request / minute / IP — generous enough for legitimate users
	// who fat-finger their email, tight enough to block enumeration.
	publicAuthLimiter := middleware.NewRateLimiter(3, time.Minute)

	r.Route("/api/v1", func(r chi.Router) {
		if adminHandler != nil {
			r.Get("/plans", middleware.AppError(adminHandler.Plans))
			submit := middleware.AppError(adminHandler.SubmitFeedback)
			authenticated := middleware.JWTAuth(authService)(submit)
			r.With(middleware.RateLimit(middleware.NewRateLimiter(6, time.Minute))).Post("/feedback", func(w http.ResponseWriter, r *http.Request) {
				if r.Header.Get("Authorization") != "" {
					authenticated.ServeHTTP(w, r)
					return
				}
				submit.ServeHTTP(w, r)
			})
		}
		if inbox != nil {
			inbox.Mount(r)
		}
		if documentHandler != nil {
			r.Get("/office/source", middleware.AppError(documentHandler.Source))
			r.Get("/office/preview-source", middleware.AppError(documentHandler.PreviewSource))
			r.Post("/s/{token}/preview-session", middleware.AppError(documentHandler.SharedPreview))
			r.Post("/office/callback", middleware.AppError(documentHandler.Callback))
			r.Post("/office/lease", middleware.AppError(documentHandler.ManageLease))
			r.Delete("/office/lease", middleware.AppError(documentHandler.ManageLease))
		}

		if authHandler != nil {
			// Public auth endpoints (no JWT required).
			r.Route("/auth", func(r chi.Router) {
				r.Post("/register", middleware.AppError(authHandler.Register))
				r.Post("/login", middleware.AppError(authHandler.Login))
				r.Post("/refresh", middleware.AppError(authHandler.Refresh))
				r.Post("/logout", middleware.AppError(authHandler.Logout))

				// Email verification — public, single-use token in body.
				r.Post("/verify-email", middleware.AppError(authHandler.VerifyEmail))

				// Password reset — public, rate-limited.
				r.With(middleware.RateLimit(publicAuthLimiter)).
					Post("/forgot-password", middleware.AppError(authHandler.ForgotPassword))
				r.With(middleware.RateLimit(publicAuthLimiter)).
					Post("/reset-password", middleware.AppError(authHandler.ResetPassword))

				// Resend verification email — requires a valid access token
				// (so we know WHO to send to) but NOT an activated account
				// (otherwise unverified users could never request a resend).
				r.Group(func(r chi.Router) {
					r.Use(middleware.JWTAuth(authService))
					r.Post("/resend-verification/me", middleware.AppError(authHandler.ResendVerification))
				})
			})
		}

		if shareLinksHandler != nil {
			r.Get("/s/{token}", middleware.AppError(shareLinksHandler.Resolve))
			r.Get("/sd/{token}", middleware.AppError(shareLinksHandler.ResolveDirectory))
			r.Get("/og/share/{token}", middleware.AppError(shareLinksHandler.ServeOG))
			r.Get("/og/share/{token}/image", middleware.AppError(shareLinksHandler.ServeCardImage))
			r.Head("/og/share/{token}/image", middleware.AppError(shareLinksHandler.ServeCardImage))
			r.Get("/og/share/dir/{token}", middleware.AppError(shareLinksHandler.ServeDirectoryOG))
			r.Get("/sitemap.xml", middleware.AppError(shareLinksHandler.ServeSitemap))
		}

		r.Group(func(r chi.Router) {
			r.Use(middleware.JWTAuth(authService))

			if adminHandler != nil {
				r.Get("/users/me/subscription", middleware.AppError(adminHandler.MySubscription))
				r.Route("/admin", adminHandler.Mount)
			}

			if usersHandler != nil {
				// /users is a single route group. The me/password/delete
				// routes must be reachable BEFORE email activation (so the
				// user can see their profile, fix username, change password
				// or abandon the account), while search/{id} require an
				// activated account. Apply RequireActivated inline via With()
				// to avoid Mount-ing /users twice (which chi panics on).
				r.Route("/users", func(r chi.Router) {
					r.Get("/me", middleware.AppError(usersHandler.GetMe))
					r.With(middleware.RequireActivated).Get("/me/storage", middleware.AppError(usersHandler.GetStorageUsage))
					r.Patch("/me", middleware.AppError(usersHandler.UpdateMe))
					r.Patch("/me/password", middleware.AppError(usersHandler.ChangePassword))
					r.Delete("/me", middleware.AppError(usersHandler.DeleteAccount))

					r.With(middleware.RequireActivated).
						Get("/search", middleware.AppError(usersHandler.SearchUsers))
					r.With(middleware.RequireActivated).
						Get("/{id}", middleware.AppError(usersHandler.GetUserByID))
				})
			}

			// Everything below requires an activated account. The
			// RequireActivated middleware reads the JWT claim set by JWTAuth
			// and rejects non-activated users with 403 account_not_activated.
			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireActivated)
				requireSpace := func(next http.Handler) http.Handler {
					if adminHandler == nil {
						return next
					}
					return adminHandler.RequireSpace(next)
				}
				if len(searchHandlers) > 0 && searchHandlers[0] != nil {
					r.Get("/search", middleware.AppError(searchHandlers[0].Search))
				}

				if filesHandler != nil {
					r.Route("/files", func(r chi.Router) {
						r.Post("/", middleware.AppError(filesHandler.Upload))
						r.Get("/recent", middleware.AppError(filesHandler.GetRecent))
						r.Post("/copy", middleware.AppError(filesHandler.Copy))
						r.Get("/jobs/{jobID}", middleware.AppError(filesHandler.MediaJob))
						r.Get("/favorites", middleware.AppError(favoritesHandler.List))
						r.Post("/{id}/favorite", middleware.AppError(favoritesHandler.Add))
						r.Delete("/{id}/favorite", middleware.AppError(favoritesHandler.Remove))
						r.Get("/{id}", middleware.AppError(filesHandler.GetMetadata))
						r.Get("/{id}/content", middleware.AppError(filesHandler.GetContent))
						r.Get("/{id}/preview", middleware.AppError(filesHandler.GetPreview))
						r.With(requireSpace).Patch("/{id}", middleware.AppError(filesHandler.Update))
						r.Post("/{id}/rename", middleware.AppError(filesHandler.Rename))
						r.Delete("/{id}", middleware.AppError(filesHandler.SoftDelete))
						r.With(requireSpace).Post("/{id}/restore", middleware.AppError(filesHandler.Restore))
						r.Delete("/{id}/permanent", middleware.AppError(filesHandler.PermanentDelete))

						if shareLinksHandler != nil {
							r.Post("/{id}/share-links", middleware.AppError(shareLinksHandler.Create))
							r.Get("/{id}/share-links", middleware.AppError(shareLinksHandler.ListByFile))
						}
						if documentHandler != nil {
							r.Post("/{id}/editor-session", middleware.AppError(documentHandler.Start))
							r.Post("/{id}/preview-session", middleware.AppError(documentHandler.Preview))
							r.Get("/{id}/versions", middleware.AppError(documentHandler.History))
							r.Get("/{id}/versions/{number}/content", middleware.AppError(documentHandler.Download))
							r.With(requireSpace).Post("/{id}/versions/{number}/restore", middleware.AppError(documentHandler.Restore))
						}
						r.Post("/{id}/convert", middleware.AppError(filesHandler.Convert))
						r.Get("/{id}/conversions", middleware.AppError(filesHandler.ListConversions))
					})
				}

				if dirsHandler != nil {
					r.Route("/directories", func(r chi.Router) {
						r.Get("/root/contents", middleware.AppError(dirsHandler.GetRootContents))
						r.Get("/{id}/contents", middleware.AppError(dirsHandler.GetContents))
						r.Get("/{id}/path", middleware.AppError(dirsHandler.GetPath))
						r.Put("/{id}/cover", middleware.AppError(dirsHandler.SetCover))
						r.Delete("/{id}/cover", middleware.AppError(dirsHandler.RemoveCover))
						r.Get("/{id}", middleware.AppError(dirsHandler.GetByID))
						r.With(requireSpace).Post("/", middleware.AppError(dirsHandler.Create))
						r.With(requireSpace).Patch("/{id}", middleware.AppError(dirsHandler.Update))
						r.Post("/{id}/rename", middleware.AppError(dirsHandler.Rename))
						r.Delete("/{id}", middleware.AppError(dirsHandler.SoftDelete))
						r.With(requireSpace).Post("/{id}/restore", middleware.AppError(dirsHandler.Restore))
						r.Delete("/{id}/permanent", middleware.AppError(dirsHandler.PermanentDelete))

						if shareLinksHandler != nil {
							r.Post("/{id}/share-links", middleware.AppError(shareLinksHandler.CreateForDirectory))
							r.Get("/{id}/share-links", middleware.AppError(shareLinksHandler.ListByDirectory))
						}
					})
				}

				if sharingHandler != nil {
					r.Get("/shared/with-me", middleware.AppError(sharingHandler.GetSharedWithMe))
					r.Get("/shared/with-me/stats", middleware.AppError(sharingHandler.GetSharedWithMeStats))
					r.With(requireSpace).Post("/shared-directories/{id}/music", middleware.AppError(sharingHandler.CreateMusicDirectory))
					r.With(requireSpace).Post("/shared-directories/{id}/photos", middleware.AppError(sharingHandler.CreatePhotoDirectory))
					r.With(requireSpace).Post("/shared-directories/{id}/video", middleware.AppError(sharingHandler.CreateVideoDirectory))
					r.Get("/shared-directories/{id}/members", middleware.AppError(sharingHandler.GetMembers))
					r.Patch("/shared-directories/{id}/members/{userId}", middleware.AppError(sharingHandler.ChangeMemberRole))
					r.Delete("/shared-directories/{id}/members/{userId}", middleware.AppError(sharingHandler.RemoveMember))
					r.Post("/shared-directories/{id}/invitations", middleware.AppError(sharingHandler.Invite))
					r.Get("/invitations", middleware.AppError(sharingHandler.GetMyInvitations))
					r.Post("/invitations/{id}/accept", middleware.AppError(sharingHandler.AcceptInvitation))
					r.Post("/invitations/{id}/decline", middleware.AppError(sharingHandler.DeclineInvitation))
					r.Delete("/invitations/{id}", middleware.AppError(sharingHandler.RemoveInvitation))
					r.Get("/shared/directories", middleware.AppError(sharingHandler.GetUserSharedDirectories))
				}

				if trashHandler != nil {
					r.Route("/trash", func(r chi.Router) {
						r.Get("/", middleware.AppError(trashHandler.GetTrashList))
						r.Delete("/", middleware.AppError(trashHandler.ClearTrash))
						r.Delete("/all", middleware.AppError(trashHandler.ClearAllTrash))
					})
				}

				if mylinksHandler != nil {
					r.Get("/links", middleware.AppError(mylinksHandler.List))
				}

				if shareLinksHandler != nil {
					r.Delete("/links", middleware.AppError(shareLinksHandler.DeleteAll))
					r.Patch("/share-links/{id}", middleware.AppError(shareLinksHandler.Update))
					r.Delete("/share-links/{id}", middleware.AppError(shareLinksHandler.Delete))
				}
			})
		})
	})

	return r
}

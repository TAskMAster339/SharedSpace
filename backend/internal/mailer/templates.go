package mailer

import (
	"embed"
	"fmt"
	"html"
	"strings"
	"time"
)

//go:embed icons/logo.png
var iconFS embed.FS

var logoData []byte

func init() {
	logoData, _ = iconFS.ReadFile("icons/logo.png")
}

func LogoBytes() []byte {
	return logoData
}

var currentYear = time.Now().Year()

func emailLayout(title, bodyHTML string) string {
	return fmt.Sprintf(`<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>%s</title>
  <style>
    .btn-primary:hover { background-color:#2563eb !important; }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#f6f6f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
  <table width="100%%" cellpadding="0" cellspacing="0" style="padding:24px 16px;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%%;">
        <tr><td style="padding-bottom:24px;text-align:center;">
          <table cellpadding="0" cellspacing="0" style="margin:0 auto;">
            <tr>
              <td style="vertical-align:middle;padding-right:10px;">
                <img src="cid:logo@sharedspace" width="32" height="32" alt="" style="display:block;border:0;">
              </td>
              <td style="vertical-align:middle;">
                <span style="font-size:18px;font-weight:700;color:#1e3a8a;letter-spacing:-0.3px;">Shared</span><span style="font-size:18px;font-weight:700;color:#3b82f6;letter-spacing:-0.3px;">Space</span>
              </td>
            </tr>
          </table>
        </td></tr>
        <tr><td style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;box-shadow:0 2px 10px -3px rgba(0,0,0,0.05);overflow:hidden;">
          %s
        </td></tr>
        <tr><td style="padding-top:20px;text-align:center;">
          <p style="margin:0 0 4px;font-size:12px;color:#9ca3af;">SharedSpace — просторный как космос</p>
          <p style="margin:0;font-size:11px;color:#b0b7c0;">&copy; %d SharedSpace</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`, title, bodyHTML, currentYear)
}

func verificationEmailBody(verifyURL string) (html, text string) {
	text = strings.Join([]string{
		"Добрый день!",
		"",
		"Спасибо за регистрацию в SharedSpace.",
		"Чтобы подтвердить ваш адрес электронной почты, перейдите по ссылке:",
		"",
		verifyURL,
		"",
		"Ссылка действительна в течение 24 часов.",
		"Если вы не регистрировались в SharedSpace, просто проигнорируйте это письмо.",
		"",
		"— Команда SharedSpace",
	}, "\n")

	body := fmt.Sprintf(`
        <div style="padding:32px 32px 28px;">
          <h1 style="margin:0 0 8px;font-size:22px;font-weight:700;color:#111827;text-align:center;">Подтвердите почту</h1>
          <p style="margin:0;font-size:15px;line-height:1.6;color:#4b5563;text-align:center;">
            Спасибо за регистрацию в SharedSpace! Чтобы завершить создание аккаунта, подтвердите ваш адрес электронной почты.
          </p>
          <table cellpadding="0" cellspacing="0" style="margin:36px auto;">
            <tr><td style="background:#3b82f6;border-radius:8px;text-align:center;">
              <a href="%s" class="btn-primary" style="display:inline-block;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:13px 36px;letter-spacing:0.2px;border-radius:8px;">Подтвердить почту</a>
            </td></tr>
          </table>
          <table cellpadding="0" cellspacing="0" style="margin:0 auto 16px;background:#f9fafb;border-radius:8px;width:100%%;">
            <tr><td style="padding:12px 16px;font-size:13px;line-height:1.5;color:#6b7280;word-break:break-all;">
              Если кнопка не работает, скопируйте ссылку в браузер:<br>
              <a href="%s" style="color:#3b82f6;text-decoration:underline;">%s</a>
            </td></tr>
          </table>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:0 0 16px;">
          <p style="margin:0;font-size:13px;line-height:1.5;color:#9ca3af;">
            Ссылка действительна в течение 24 часов. Если вы не регистрировались в SharedSpace, просто проигнорируйте это письмо.
          </p>
        </div>
`, verifyURL, verifyURL, verifyURL)

	html = emailLayout("Подтверждение почты — SharedSpace", body)
	return html, text
}

func passwordResetEmailBody(resetURL string) (html, text string) {
	text = strings.Join([]string{
		"Здравствуйте!",
		"",
		"Мы получили запрос на восстановление пароля для вашего аккаунта SharedSpace.",
		"Чтобы задать новый пароль, перейдите по ссылке:",
		"",
		resetURL,
		"",
		"Ссылка действительна в течение 1 часа.",
		"Если вы не запрашивали восстановление пароля, проигнорируйте это письмо — ваш пароль останется без изменений.",
		"",
		"— Команда SharedSpace",
	}, "\n")

	body := fmt.Sprintf(`
        <div style="padding:32px 32px 28px;">
          <h1 style="margin:0 0 8px;font-size:22px;font-weight:700;color:#111827;text-align:center;">Восстановление пароля</h1>
          <p style="margin:0;font-size:15px;line-height:1.6;color:#4b5563;text-align:center;">
            Мы получили запрос на сброс пароля для вашего аккаунта SharedSpace. Нажмите кнопку ниже, чтобы задать новый пароль.
          </p>
          <table cellpadding="0" cellspacing="0" style="margin:48px auto;">
            <tr><td style="background:#3b82f6;border-radius:8px;text-align:center;">
              <a href="%s" class="btn-primary" style="display:inline-block;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:13px 36px;letter-spacing:0.2px;border-radius:8px;">Сбросить пароль</a>
            </td></tr>
          </table>
          <table cellpadding="0" cellspacing="0" style="margin:0 auto 16px;background:#f9fafb;border-radius:8px;width:100%%;">
            <tr><td style="padding:12px 16px;font-size:13px;line-height:1.5;color:#6b7280;word-break:break-all;">
              Если кнопка не работает, скопируйте ссылку в браузер:<br>
              <a href="%s" style="color:#3b82f6;text-decoration:underline;">%s</a>
            </td></tr>
          </table>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:0 0 16px;">
          <p style="margin:0;font-size:13px;line-height:1.5;color:#9ca3af;">
            Ссылка действительна в течение 1 часа. Если вы не запрашивали восстановление пароля, просто проигнорируйте это письмо — ваш пароль останется без изменений.
          </p>
        </div>
`, resetURL, resetURL, resetURL)

	html = emailLayout("Сброс пароля — SharedSpace", body)
	return html, text
}

func FeedbackEmail(id int64, topic, body, origin string, reply bool) (string, string, string) {
	title := "Обращение принято"
	if reply {
		title = "Ответ поддержки"
	}
	subject := fmt.Sprintf("%s №%d · SharedSpace", title, id)
	link := strings.TrimRight(origin, "/") + "/feedback"
	content := fmt.Sprintf(`<div style="padding:32px 28px;color:#1e293b;overflow-wrap:anywhere">
 <p style="margin:0;color:#2563eb;font-size:14px">Обращение №%d</p>
 <h1 style="font-size:24px;margin:8px 0 20px">%s</h1>
 <p style="color:#475569;font-size:15px">%s</p>
 <div style="font-size:16px;line-height:1.6;border-top:1px solid #e2e8f0;padding:20px 0 28px">%s</div>
 <a href="%s" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:13px 20px;border-radius:10px;font-weight:600">Открыть SharedSpace</a></div>`, id, title, html.EscapeString(topic), strings.ReplaceAll(html.EscapeString(body), "\n", "<br>"), html.EscapeString(link))
	return subject, emailLayout(subject, content), subject + "\n" + topic + "\n\n" + body + "\n\n" + link
}

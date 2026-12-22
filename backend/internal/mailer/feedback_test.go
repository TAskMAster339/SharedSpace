package mailer

import (
	"mime"
	"net/mail"
	"strings"
	"testing"
)

func TestFeedbackEmail(t *testing.T) {
	for _, reply := range []bool{false, true} {
		subject, markup, text := FeedbackEmail(25, "<topic>", "<script>\nОтвет", "https://example.org/", reply)
		raw := buildMessage("from@example.org", "SharedSpace", "to@example.org", subject, markup, text, LogoBytes())
		message, err := mail.ReadMessage(strings.NewReader(raw))
		if err != nil {
			t.Fatal(err)
		}
		header := message.Header.Get("Subject")
		decoded, err := new(mime.WordDecoder).DecodeHeader(header)
		if err != nil || decoded != subject || !strings.HasPrefix(header, "=?") || !strings.Contains(decoded, "№25") {
			t.Fatal(header, err)
		}
		if strings.Contains(markup, "<script>") || !strings.Contains(markup, "&lt;topic&gt;") || !strings.Contains(markup, "&lt;script&gt;<br>Ответ") || !strings.Contains(text, "Ответ") || !strings.Contains(raw, "https://example.org/feedback") || !strings.Contains(raw, "multipart/alternative") {
			t.Fatal("invalid feedback message")
		}
	}
}

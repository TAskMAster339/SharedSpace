package search

import (
	"strings"
	"unicode/utf8"

	"sharedspace/internal/apperror"
)

func ParseQuery(raw, kind string) (string, string, error) {
	q := strings.TrimSpace(raw)
	for prefix, target := range map[string]string{"/f": "files", "/d": "directories", "/u": "users"} {
		if strings.EqualFold(q, prefix) || (len(q) > len(prefix) && strings.EqualFold(q[:len(prefix)], prefix) && (q[len(prefix)] == ' ' || q[len(prefix)] == '\t')) {
			if kind != "" && kind != "all" && kind != target {
				return "", "", apperror.Validation("префикс не соответствует категории")
			}
			kind = target
			q = strings.TrimSpace(q[len(prefix):])
			break
		}
	}
	if kind == "" {
		kind = "all"
	}
	if kind != "all" && kind != "files" && kind != "directories" && kind != "users" {
		return "", "", apperror.Validation("неверная категория поиска")
	}
	if !utf8.ValidString(q) || utf8.RuneCountInString(q) < 2 || utf8.RuneCountInString(q) > 128 || strings.ContainsRune(q, 0) {
		return "", "", apperror.Validation("запрос должен содержать от 2 до 128 символов")
	}
	return q, kind, nil
}

// Pattern converts shell wildcards to a parameterized LIKE pattern. Literal SQL
// metacharacters never become wildcards. Backslash quotes a literal *, ? or \.
func Pattern(q string, wildcards bool) string {
	var b strings.Builder
	hasWildcard := false
	runes := []rune(q)
	for i := 0; i < len(runes); i++ {
		r := runes[i]
		if wildcards && r == '\\' && i+1 < len(runes) && strings.ContainsRune("*?\\", runes[i+1]) {
			i++
			r = runes[i]
		} else if wildcards && (r == '*' || r == '?') {
			hasWildcard = true
			if r == '*' {
				b.WriteByte('%')
			} else {
				b.WriteByte('_')
			}
			continue
		}
		if r == '%' || r == '_' || r == '\\' {
			b.WriteByte('\\')
		}
		b.WriteRune(r)
	}
	if hasWildcard {
		return b.String()
	}
	return "%" + b.String() + "%"
}

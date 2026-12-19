package androidcompat

import "strings"

// fieldLabels names GRAM API fields the way the profile form does, for refusal messages.
var fieldLabels = map[string]string{
	"username": "Ник", "display_name": "Имя", "bio": "О себе", "location": "Место", "website_url": "Сайт",
	"birthday": "Дата рождения", "avatar_url": "Аватар", "cover_url": "Обложка", "related_usernames": "Другие ники",
	"interests": "Интересы", "profile_links": "Ссылки", "profile_song_url": "Ссылка на трек", "theme_from": "Цвет",
	"theme_to": "Цвет", "name_marks": "Значки", "telegram_url": "Telegram", "github_url": "GitHub",
	"url": "Адрес ссылки", "title": "Название ссылки",
}

// validationMessage turns FastAPI's 422 detail list into one readable sentence, so the app
// says which field to fix instead of a bare "rejected".
func validationMessage(detail any) string {
	for _, entry := range array(detail) {
		row := object(entry)
		location := array(row["loc"])
		field := ""
		if len(location) > 0 {
			field = text(location[len(location)-1])
			if field == "" && len(location) > 1 {
				field = text(location[len(location)-2])
			}
		}
		label := fieldLabels[field]
		if label == "" {
			label = field
		}
		reason := strings.TrimSpace(text(row["msg"]))
		if label == "" {
			return reason
		}
		if reason == "" {
			return "Проверьте поле «" + label + "»"
		}
		return "Проверьте поле «" + label + "»: " + reason
	}
	return ""
}

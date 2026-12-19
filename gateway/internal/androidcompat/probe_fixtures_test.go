package androidcompat

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"testing"
)

// TestWriteNativeProbeFixtures writes adapter output for PayloadProbe, which decodes it
// with the serializers and mappers of the installed APK. Skipped unless
// GRAM_PROBE_OUT names a directory. Fixtures contain synthetic data only.
func TestWriteNativeProbeFixtures(t *testing.T) {
	out := os.Getenv("GRAM_PROBE_OUT")
	if out == "" {
		t.Skip("GRAM_PROBE_OUT not set")
	}
	s := testAdapter(t, func(http.ResponseWriter, *http.Request) { t.Fatal("unexpected upstream") })
	user := Object{"id": testChatID, "username": "fixture", "display_name": "Fixture", "is_premium": true,
		"profile_color": "red", "profile_layout": "telegram", "name_effect": "glow", "avatar_ring": "spin",
		"profile_song_title": "Song", "profile_song_artist": "Band", "profile_song_url": "/media/songs/a.mp3",
		"name_marks": []any{"crown", "alien"}, "profile_links": []any{Object{"url": "https://imlarp.xyz", "title": "Site"}},
		"followers_count": 3, "following_count": 2}
	withImage := Object{}
	for key, value := range user {
		withImage[key] = value
	}
	withImage["cover_url"] = "/media/covers/c.png"
	delete(withImage, "profile_song_title")
	delete(withImage, "profile_song_url")
	person := Object{"id": testChatID, "username": "fixture", "display_name": "Fixture"}
	request := s.nativePerson(person)
	request["id"] = testMessageID
	conv := conversation(Object{"id": testChatID, "kind": "direct", "title": "Fixture"})
	conv["folderId"] = folderA
	fixtures := map[string]any{
		"ProfileEnvelopePayload.gradient-music": Object{"profile": s.profile(user)},
		"ProfileEnvelopePayload.image-cover":    Object{"profile": s.profile(withImage)},
		"ChatFoldersPayload":                    Object{"folders": []any{nativeFolder(Object{"id": folderA, "title": "Работа", "position": json.Number("0")})}},
		"ChatFolderEnvelope":                    Object{"folder": nativeFolder(Object{"id": folderB, "title": "Друзья", "position": json.Number("1")})},
		"FollowRequestsPayload":                 Object{"requests": []any{request}},
		"BlockedUsersPayload":                   Object{"blocked": []any{s.nativePerson(person)}},
		"FollowStatePayload":                    nativeFollowState(Object{"is_following": false, "requested": true, "followers_count": json.Number("4")}),
		"ConversationsPayload":                  Object{"conversations": []any{conv}},
		"ProfileEnvelopePayload.own-privacy": func() Object {
			own := s.profile(Object{"id": testChatID, "username": "fixture", "status_emoji": "🔥", "paid_subscription_enabled": true,
				"subscription_price_stars": json.Number("50"), "is_subscribed": false})
			own["hideReadTime"], own["messagePolicy"], own["groupInvitePolicy"] = true, "FOLLOWING", "NOBODY"
			return Object{"profile": own}
		}(),
		"FriendsSummaryPayload": Object{"isOwner": false, "total": 3, "bestCount": 0, "maxBest": 0,
			"grid":   []any{friendPerson(person)},
			"online": Object{"count": 1, "sample": []any{friendPerson(person)}}, "mutual": Object{"count": 0, "sample": []any{}}, "weAreBest": false},
		"FriendsPagePayload": Object{"people": []any{friendPerson(person)}, "nextOffset": 30},
		"SocialUsersPayload": Object{"users": []any{Object{"id": testChatID, "username": "fixture", "displayName": "Fixture",
			"verificationBadge": "NONE", "isFollowing": false, "isViewer": false, "viewedAt": "2026-12-05T10:00:00Z"}}},
		"NotificationsEnvelope": Object{"notifications": []any{
			s.nativeNotification(Object{"id": testMessageID, "kind": "follow_request", "actor": person, "entity_id": testChatID, "created_at": "2026-12-05T10:00:00Z"}),
			s.nativeNotification(Object{"id": testChatID, "kind": "system", "actor": nil, "is_read": true, "created_at": "2026-12-05T10:00:00Z"}),
		}, "unreadCount": 1, "pageInfo": pageInfo(false, nil)},
		"SessionsPayload": Object{"sessions": []any{Object{"id": testChatID, "userAgent": "GRAM-Android-Compatibility/0.1",
			"ipAddress": nil, "deviceName": nil, "platform": sessionPlatform("GRAM-Android-Compatibility/0.1"), "appVersion": nil,
			"createdAt": "2026-12-05T10:00:00Z", "lastSeenAt": nil, "current": true}}},
		"OrganizationsOverviewPayload": func() Object {
			org := Object{"id": testChatID, "name": "QA", "glyph_type": "LETTER", "glyph": "Q", "glyph_color": "AUTO", "color_from": "#112233", "color_to": "#445566"}
			summary := object(nativeOrganizationBadge(org))
			summary["membersCount"], summary["ownersCount"], summary["isCreator"] = 2, 1, true
			return Object{"priceStars": 500, "ownerPriceStars": 100, "ownerLimit": 5, "memberLimit": 100,
				"organizations": []any{summary}, "membership": nativeOrganizationBadge(org)}
		}(),
		"OrganizationEnvelopePayload": Object{"organization": nativeOrganizationBadge(Object{"id": testChatID, "name": "QA", "glyph_type": "EMOJI", "glyph": "🚀"})},
		"OrganizationCardPayload": Object{"organization": nativeOrganizationBadge(Object{"id": testChatID, "name": "QA"}),
			"owner": Object{"username": "fixture", "displayName": "Fixture", "avatarUrl": nil}, "membersCount": 2},
		"OrganizationMembersPayload": Object{"members": []any{nativeOrganizationMember(s, Object{"id": testChatID, "username": "fixture",
			"display_name": "Fixture", "is_owner": true, "is_creator": true, "is_viewer": true})}},
		"ProfileEnvelopePayload.native-catalog": Object{"profile": s.profile(Object{"id": testChatID, "username": "fixture", "is_premium": true,
			"profile_color": "violet", "profile_decoration": "cat_ears", "avatar_ring": "pixel_pulse", "name_font": "bad_script",
			"profile_effect": "sweep", "card_pattern": "plate", "theme_from": "#aabbcc", "theme_to": "#112233"})},
		"ProfileEnvelopePayload.links-verified": Object{"profile": s.profile(Object{"id": testChatID, "username": "fixture",
			"is_verified": true, "verification_tier": "founder", "telegram_url": "https://t.me/fixture",
			"profile_links": []any{Object{"url": "https://example.org", "title": ""}, Object{"url": "https://imlarp.xyz", "title": "Site"}}})},
		"ProfileEnvelopePayload.ring-laurel":    Object{"profile": s.profile(Object{"id": testChatID, "username": "fixture", "avatar_ring": "laurel"})},
		"ProfileEnvelopePayload.card-gold":      Object{"profile": s.profile(Object{"id": testChatID, "username": "fixture", "card_frame": "gold"})},
		"ProfileEnvelopePayload.card-blueprint": Object{"profile": s.profile(Object{"id": testChatID, "username": "fixture", "card_frame": "blueprint"})},
		"ProfileEnvelopePayload.ring-dashed":    Object{"profile": s.profile(Object{"id": testChatID, "username": "fixture", "avatar_ring": "dashed"})},
		"ProfileEnvelopePayload.organization": func() Object {
			p := s.profile(Object{"id": testChatID, "username": "fixture"})
			p["organization"] = nativeOrganizationBadge(Object{"id": testChatID, "name": "QA", "glyph_type": "SVG",
				"glyph_svg": "<svg xmlns='http://www.w3.org/2000/svg'/>", "glyph_color": "WHITE", "color_from": "#000000", "color_to": "#ffffff"})
			return Object{"profile": p}
		}(),
		"NewcomersPayload": Object{"people": []any{Object{"id": testChatID, "username": "fixture", "displayName": "Fixture",
			"avatarUrl": nil, "joinedAt": "2026-12-05T10:00:00Z"}}},
		"OnboardingSuggestionsPayload": Object{"people": []any{s.nativePerson(person)}},
		"PeopleYouMayKnowEnvelope":     Object{"people": []any{s.nativePerson(person)}},
		"UsernameCheckPayload":         Object{"status": "taken", "issue": "@x — это аккаунт пользователя"},
		"ProfileEnvelopePayload.viewer-mute": func() Object {
			other := s.profile(Object{"id": testChatID, "username": "fixture"})
			other["notificationsMutedByViewer"], other["language"], other["screenshotAlertEnabled"] = true, "uk", true
			return Object{"profile": other}
		}(),
		"MeAccountEnvelopePayload": Object{"account": func() Object {
			acc := account(Object{"id": testChatID, "username": "fixture", "display_name": "Fixture"}, "")
			acc["twoFactorEnabled"], acc["twoFactorMethod"] = true, "TOTP"
			return acc
		}()},
	}
	for name, value := range fixtures {
		encoded, err := json.Marshal(value)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(out, name+".json"), encoded, 0o600); err != nil {
			t.Fatal(err)
		}
	}
}

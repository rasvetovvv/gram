# GRAM для iOS

Нативное приложение на SwiftUI для сайта GRAM (imlarp.xyz): тот же API и аккаунт, что у сайта,
структура как у Android-приложения (шесть вкладок, настройки, подарки в чате и профиле),
стекло как у Telegram на iOS — Liquid Glass на iOS 26, материал на iOS 17–18.

## Сборка

GitHub Actions (`.github/workflows/ios-ipa.yml`) собирает `GRAM.ipa` без подписи на облачном Mac
при каждом пуше в ветку `ios-app` (или вручную: Actions → iOS IPA → Run workflow).
Готовый файл — в артефакте `GRAM-ipa` запуска.

Локально на Mac: `brew install xcodegen && cd ios && xcodegen generate && open GRAM.xcodeproj`.

## Установка на iPhone

1. Скачайте артефакт `GRAM-ipa` из последнего успешного запуска и распакуйте `GRAM.ipa`.
2. В iloader (или Sideloadly/AltStore) выберите `GRAM.ipa` и подпишите своим Apple ID.
3. На iPhone: Настройки → Основные → VPN и управление устройством → доверять вашему Apple ID.

С бесплатным Apple ID приложение работает 7 дней, потом его нужно переустановить.

# Организации r2 — текст интерфейса

Продолжение `../web-release-20261205-organizations-r1/`: изменён только `organizations-view.tsx`. Счётчик участников склоняется по текущему языку; сообщение об успешном сохранении реагирует на переключение языка. Поведение API, цены, права и платные действия не менялись.

`tsc --noEmit` и ESLint прошли. Выпуск проверяет хэш r1 из `base-hashes.txt`, собирает образ, ждёт health и проверяет `/login`; при ошибке переключения откатывает образ.

Образ: `gram-imlarp-web:20261205-organizations-r2`. Предыдущий образ: `gram-imlarp-web:before-20261205-organizations-r2` (r1). Откат сайта:

```bash
cd /opt/gram-imlarp
docker compose -p gram-imlarp -f compose.yaml -f compose.override.yaml -f /tmp/gram-web-stage.20261205-organizations-r2/rollback.override.yaml up -d --no-deps --wait web
```

При откате runtime исходный файл остаётся новой версии: перед следующим выпуском нужно снять свежие хэши и осознанно согласовать исходник с выбранным образом. Не запускать старый release-скрипт повторно поверх изменившегося production.

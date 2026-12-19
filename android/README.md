# GRAM для Android

Нативный клиент на Kotlin и Jetpack Compose. `MainActivity` показывает приветствие при первом запуске, затем открывает вход через API GRAM. Сборка обращается к `https://imlarp.xyz` по HTTPS.

Откройте папку `android` в Android Studio. Для сборки нужны Android SDK 36, Build Tools 36.0.0 и JDK 17 или новее. В Windows можно использовать Java из Android Studio.

```powershell
.\gradlew.bat :app:assembleDebug :app:lintDebug
```

Gradle кладёт APK в `app/build/outputs/apk/debug/app-debug.apk`. Его можно установить на телефон или в BlueStacks.

В этой сборке доступны экран первого запуска, вход с поддержкой запроса кода, список чатов и текстовая переписка. Для секретных чатов требуется отдельная реализация регистрации ключей на Android. Сессия хранится в памяти процесса.

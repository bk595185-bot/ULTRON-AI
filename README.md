# ULTRON Android

ULTRON is a Hindi + English, Ultron-inspired personal assistant starter project. It includes a futuristic Android-ready interface, chat UI, speech input/output where supported, image upload, local date/time commands, and an optional secure AI backend.

## Important security note
Do **not** put an AI provider API key in the Android app. The app calls your backend at `/api/chat`; the backend reads `OPENAI_API_KEY` from its environment.

## 1. Run the backend locally
Requirements: Node.js 20+.

```bash
npm install
cp .env.example .env
```

Set `OPENAI_API_KEY` in `.env`, then:

```bash
npm start
```

The server runs at `http://localhost:3000`. For an Android phone, `localhost` means the phone itself, not your computer. Deploy the `server` plus `www` app to a trusted HTTPS host, or use a secure tunnel for development. Add that HTTPS base URL in ULTRON Settings.

## 2. Build Android project
Requirements: Node.js 20+, Android Studio / Android SDK.

```bash
npm install
npx cap add android
npx cap sync android
npx cap open android
```

In Android Studio, build a debug APK using Build > Build Bundle(s) / APK(s) > Build APK(s).

## 3. Build APK with GitHub Actions
1. Create a GitHub repository and upload all project files.
2. Open Actions and run **Android Build** (workflow_dispatch).
3. Download the `ULTRON-debug-apk` artifact from the completed workflow.
4. Install the APK on your Android phone.

## Current capabilities and limits
- Chat replies require a deployed backend and a valid server-side API key.
- Voice recognition and speech synthesis depend on Android/WebView language services and permissions; availability can vary by device.
- Image understanding is sent to the configured AI backend.
- The app does not silently control the phone, read private data, or execute arbitrary commands. Future device actions must use Android-supported APIs and explicit permissions/confirmation.
- Chat history is currently held in app memory for the current session; persistent encrypted memory can be added in a later version.

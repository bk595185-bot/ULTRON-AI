# ULTRON — Hybrid Android AI Assistant

A single consolidated Android project inspired by OpenJarvis' local-first, pluggable architecture. It is an original Android implementation, not a direct port or a copy of OpenJarvis.

## Included
- Capacitor Android shell and dark ULTRON interface.
- Hindi/English chat UI, voice input where supported by Android WebView, and local chat history.
- Local command fallback (identity, date/time, simple arithmetic).
- Configurable local OpenAI-compatible model endpoint.
- Optional online gateway supporting OpenAI, Google Gemini, Anthropic Claude, and compatible providers.
- GitHub Actions workflow to build a debug APK.
- Provider API keys kept on the server, not embedded in the app.

## Important: what is and is not turnkey
This repository is a complete starter implementation and build pipeline, but it does **not** contain AI model weights or a bundled Android inference runtime. Offline AI answers require a separately installed Android-compatible local inference runtime and model that exposes an OpenAI-compatible `/v1/chat/completions` endpoint. Configure its URL in Settings. Until then, offline mode supports local commands and saved history, not general-purpose LLM reasoning.

The online gateway is optional and must be deployed by you or a trusted administrator. Add provider keys to `server/.env` on the server only. Never put API keys in the Android app or commit `.env`.

Voice recognition depends on Android's installed speech services and WebView support. TTS can be added using Android's installed voices; the current build does not guarantee a metallic robotic voice.

## Build Android APK (GitHub Actions)
1. Upload this project to a GitHub repository.
2. Open **Actions** → **ULTRON Android Build** → **Run workflow**.
3. Wait for the workflow to finish successfully.
4. Open the workflow run → **Artifacts** → download `ULTRON-debug-apk`.
5. Extract the artifact and install `app-debug.apk` on your Android device.

For a local development build:
```bash
npm install
npm run build
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
```

## Run the optional cloud gateway
```bash
npm install
cp server/.env.example server/.env
# Edit server/.env with your provider keys on a private server.
node server/index.js
```
Set the public HTTPS gateway URL in the app's Settings.

## Local model endpoint
Set a local runtime endpoint in Settings, for example `http://127.0.0.1:8080/v1`, if your Android local runtime exposes the OpenAI-compatible API. Model weights are not included because their size and licensing vary.

## Privacy and safety
- Chat history is stored locally in browser/app storage.
- Clearing chat history removes the local stored conversation list.
- Cloud requests are sent to the provider selected in Settings through your configured gateway.
- Android permissions and device-level actions are not silently bypassed; this project does not implement unrestricted background control.

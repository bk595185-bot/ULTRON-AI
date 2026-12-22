# ULTRON — Hybrid AI Android Project (Consolidated)

This is the consolidated Android app + secure online AI gateway source. It is designed as a local-first, pluggable assistant inspired by OpenJarvis concepts; it is not a direct port of the desktop OpenJarvis project.

## Included
- Capacitor Android app and ULTRON interface.
- Hindi/English chat, speech input where Android WebView supports it, speech output using installed Android voices, local chat history.
- Local commands for identity, date/time and simple arithmetic.
- Configurable OpenAI-compatible local model endpoint.
- Secure Node.js gateway for OpenAI, Gemini, Anthropic Claude and OpenAI-compatible services.
- Gateway health, provider status, test-connection endpoints, rate limiting and GitHub Actions Android debug APK workflow.
- Render Blueprint (`render.yaml`) for deploying the gateway.

## Important requirements (cannot be bundled into an APK)
1. **Online AI needs a deployed gateway and at least one provider API key.** Deploy this repository's `render.yaml` using Render (or another Node.js host), then add the provider key as a server environment variable. Never put API keys in the app, GitHub source, screenshots or chat. Provider API usage may cost money; have a parent/guardian manage billing if needed.
2. **Offline general-purpose AI needs a local model and Android inference runtime.** Model weights are not bundled because model size, device compatibility and licensing vary. The app can use a local runtime that exposes an OpenAI-compatible `/v1/chat/completions` endpoint. Until that runtime is installed and configured, offline mode provides local commands and chat history, not full LLM answers.
3. Voice recognition and speech output depend on Android's installed speech services and voices. A metallic voice is not guaranteed by browser TTS.

## Deploy online AI gateway
1. Push this repository to a private GitHub repository.
2. In Render, create a new Blueprint and select this repository; Render reads `render.yaml` and deploys the Node service.
3. In the Render service's Environment settings, add at least one key: `OPENAI_API_KEY`, `GEMINI_API_KEY`, or `ANTHROPIC_API_KEY`. Add keys only there, not to this repository. Use the provider's official dashboard and follow its age/billing requirements with a parent/guardian.
4. Copy the deployed HTTPS service URL. Open ULTRON → Settings, select the provider, paste the URL into **Secure backend URL**, save, then press **Test AI connection**.
5. For other providers, configure `COMPAT_BASE_URL`, `COMPAT_API_KEY`, and `COMPAT_MODEL` on the server and select OpenAI-compatible provider.

## Build Android APK (GitHub Actions)
1. Upload the project files to your GitHub repository (repository root must contain `package.json`).
2. Open Actions → **ULTRON Android Build** → Run workflow.
3. Download `ULTRON-debug-apk` from the successful workflow run and install `app-debug.apk`.

## Local development
```bash
npm install
npm run build
npx cap add android   # only first time
npx cap sync android
```
Run gateway locally with `cp server/.env.example server/.env`, fill provider keys in `.env`, then `npm run start:gateway`. Do not commit `.env`.

## Privacy and safety
- Conversation history is stored in app local storage.
- Cloud chat content is sent to the selected provider through the gateway.
- The gateway has a basic request rate limit. For a public production service, add authentication and stronger abuse controls before sharing the URL.
- Android permissions and device actions are not bypassed; this project does not provide unrestricted device control.

# NEXORIS Deployment & Multi-Platform Packaging Guide

## 1. Environment Variables
Set the following environment variables on your server runtime (never expose secrets in `VITE_*` client vars):
- `OPENAI_API_KEY`: OpenAI API key for the AI Life & Fitness Coach (`/api/ai/coach`); server-side only.
- `OPENAI_MODEL`: Optional model override (`gpt-4.1-mini`, `gpt-4.1`, or `gpt-4o-mini`).
- `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`: Server-side Supabase project URL and publishable key.
- `APP_URL`: Public origin URL of the hosted web application.
- `ENCRYPTION_MASTER_KEY`: **Required before exchange connections are enabled.** Generate a stable 32-byte key with `openssl rand -hex 32` and store it in the server secret manager. Never commit it, expose it as a `VITE_*` variable, or rotate it without first migrating/reconnecting encrypted exchange credentials. Keep the same key across restarts and deployments.
- `WAAFIPAY_MERCHANT_UID`, `WAAFIPAY_API_USER_ID`, `WAAFIPAY_API_KEY` (optional): Required only when official WaafiPay merchant API onboarding is approved.

### Required production checks
- Run on Node.js `>=22.18.0` (or use the supported Bun runtime) for the Vite 8 / TypeScript server toolchain.
- User records and private uploads are stored in Supabase with per-user row-level and object-level security policies.
- Back up the Supabase database and Storage bucket regularly.
- Configure HTTPS at the edge and restrict access to server secrets to the runtime identity only.

## 2. Supabase Auth and Frontend Configuration
- Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the frontend build; the publishable key is intended for browser use with RLS enabled.
- Enable Email authentication in Supabase Dashboard -> Authentication -> Providers.
- Enable Email authentication in Supabase Dashboard -> Authentication -> Providers.
- If Google sign-in is required, configure the Google OAuth client ID and secret in Supabase Auth, and add the deployed app URL to the allowed redirect URLs.
- Configure the Supabase Site URL and email confirmation redirect destinations before production sign-up testing.
- The application stores per-user workspace data in the RLS-protected `user_records`, `user_workspaces`, and `user_private_profiles` tables. Private uploads use the `nexoris-user-files` Storage bucket.

## 4. Web & PWA Build
```bash
npm install
npm run build
NODE_ENV=production npm start
```
The Express server (`server.ts`) serves `/api/*` endpoints and the compiled `dist/` SPA + PWA manifest/service worker on port `3000`.

## 5. Desktop Packaging (Windows, macOS, Linux)
Electron wrapper files live in `desktop/`:
```bash
cd desktop
npm install --save-dev electron electron-builder
NEXORIS_URL=https://your-deployed-nexoris-url npm run dist
```
*(Native desktop `.exe`, `.dmg`, and `.AppImage` installers require running `electron-builder` on target host OS/tooling and are not compiled inside this Linux web container.)*

## 6. Mobile Packaging (Android & iOS)
Capacitor config is ready in `capacitor.config.ts`:
```bash
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npx cap sync
```
*(Android `.apk`/`.aab` requires Android SDK/Gradle and iOS `.ipa` requires macOS/Xcode.)*


> Migration note: this branch is an in-progress Firebase-to-Supabase conversion. Supabase Auth, the per-user data adapter, private Storage routes, and the OpenAI server endpoint have been migrated on this branch. Existing Firebase configuration/dependencies are retained temporarily for rollback safety. Run lint, tests, build, and end-to-end account/data/file/AI checks before deploying. Existing Firebase user data must be exported and mapped to new Supabase user IDs before switching any existing account.

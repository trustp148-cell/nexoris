# NEXORIS Deployment & Multi-Platform Packaging Guide

## 1. Environment Variables
Set the following environment variables on your server runtime (never expose secrets in `VITE_*` client vars):
- `GEMINI_API_KEY`: Google Gemini API key for the AI Life & Fitness Coach (`/api/ai/coach`).
- `APP_URL`: Public origin URL of the hosted web application.
- `ENCRYPTION_MASTER_KEY`: 32+ character master secret used by `src/server/cryptoVault.ts` for AES-256-GCM encryption of Binance/Bybit read-only API credentials.
- `WAAFIPAY_MERCHANT_UID`, `WAAFIPAY_API_USER_ID`, `WAAFIPAY_API_KEY` (optional): Required only when official WaafiPay merchant API onboarding is approved.

## 2. Firebase Console Prerequisites
- **Google Sign-In**: Enabled via `firebase-applet-config.json` project (`ai-studio-applet-webapp-a616d`).
- **Email/Password Sign-In**: If `auth/operation-not-allowed` appears when testing Email/Password sign-up, enable the **Email/Password** provider in Firebase Console -> Authentication -> Sign-in method.
- **Firestore Rules**: Deployed from `firestore.rules` with `email_verified == true` enforcement and tenant isolation under `/users/{userId}/...`.

## 3. Web & PWA Build
```bash
npm install
npm run build
NODE_ENV=production npm start
```
The Express server (`server.ts`) serves `/api/*` endpoints and the compiled `dist/` SPA + PWA manifest/service worker on port `3000`.

## 4. Desktop Packaging (Windows, macOS, Linux)
Electron wrapper files live in `desktop/`:
```bash
cd desktop
npm install --save-dev electron electron-builder
NEXORIS_URL=https://your-deployed-nexoris-url npm run dist
```
*(Native desktop `.exe`, `.dmg`, and `.AppImage` installers require running `electron-builder` on target host OS/tooling and are not compiled inside this Linux web container.)*

## 5. Mobile Packaging (Android & iOS)
Capacitor config is ready in `capacitor.config.ts`:
```bash
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npx cap sync
```
*(Android `.apk`/`.aab` requires Android SDK/Gradle and iOS `.ipa` requires macOS/Xcode.)*

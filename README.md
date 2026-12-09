# ReFind AI

**Beyond Finding. Towards Recovery.**

An intelligent, accessible, situation-aware lost, found, theft assistance, and recovery platform powered by Google Gemini and Firebase Firestore, deployed on **Vercel**.

## Tech Stack
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons
- **Backend:** Node.js, Express, TypeScript, Zod, Multer, Helmet (Vercel Serverless via `api/index.ts`)
- **AI:** Google Gemini (`@google/genai`)
- **Persistence:** Isolated JSON store in `.local-data/` (local dev/demo only) & Firebase Firestore (production)
- **Deployment:** Vercel (`vercel.json` + `dist/client` static CDN + `api/index.ts` serverless API)

## Local Development

1. Copy `.env.example` to `.env` and add your `GEMINI_API_KEY`:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   pnpm install
   ```
3. Run development servers (Express API on `:8080`, Vite client on `:5173` with `/api` proxy):
   ```bash
   pnpm dev
   ```
4. Run typecheck, tests, and production build:
   ```bash
   pnpm run typecheck
   pnpm test
   pnpm run build
   pnpm start
   ```

## Vercel Production Deployment

1. Push the single `main` branch to a public GitHub repository.
2. Import the repository in **Vercel** (Framework Preset: **Other** or **Vite**; `vercel.json` configures `pnpm run build:client`, `outputDirectory: dist/client`, and `/api/*` → `/api/index.ts`).
3. Set these Environment Variables in Vercel:
   - `NODE_ENV=production`
   - `STORAGE_MODE=firestore`
   - `GEMINI_API_KEY=<your-gemini-api-key>`
   - `GEMINI_MODEL=gemini-3.5-flash-lite`
   - `SESSION_SECRET=<long-random-secret>`
   - `FIREBASE_SERVICE_ACCOUNT_JSON=<full-service-account-json-or-base64>` (or `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`)
4. Disable Vercel Deployment Protection / Authentication on Production so hackathon judges can access the public URL directly.

## Health Check
`GET /api/health` returns service status, storage mode (`local` or `firestore`), and whether Gemini AI is configured.

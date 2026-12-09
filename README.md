# ReFind AI

**Beyond Finding. Towards Recovery.**

An intelligent, accessible, situation-aware lost, found, theft assistance, and recovery platform powered by Google Gemini and Google Cloud.

## Tech Stack
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons
- **Backend:** Node.js, Express, TypeScript, Zod, Multer, Helmet
- **AI:** Google Gemini (`@google/genai`)
- **Persistence:** Local isolated JSON store (dev/demo) & Google Cloud Firestore (production)
- **Deployment:** Docker & Google Cloud Run (single unified service)

## Local Development

1. Copy `.env.example` to `.env` and set `GEMINI_API_KEY` (optional for UI/local storage demo, required for live Gemini AI features):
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

## Health Check
`GET /api/health` returns service status, storage mode (`local` or `firestore`), and whether Gemini AI is configured.

## Deployment (Google Cloud Run)
See `Dockerfile` and environment variables in `.env.example`:
- `NODE_ENV=production`
- `PORT=8080`
- `STORAGE_MODE=firestore`
- `GEMINI_API_KEY=<secret>`
- `SESSION_SECRET=<random-secret>`

# AGENTS.md — Shared Engineering & Collaboration Rules

All AI assistants (Antigravity models, Claude Code, etc.) working on **ReFind AI** MUST read `PROJECT.md`, `TASKS.md`, and `HANDOVER.md` before making changes.

## 1. Collaboration Protocol
- **Single Git Branch:** Work strictly on `main`. Never create extra long-lived branches.
- **No Recreating:** Never wipe or re-scaffold existing modules. Extend cleanly.
- **No Overwriting Active Work:** Check `git status` and `HANDOVER.md` before editing shared files.
- **Repo Size Limit:** Keep the repository well under 10 MB (never commit `node_modules/`, `dist/`, `.local-data/`, or large binary assets).
- **Git Checkpoints:** Create clean, verified commits after each completed milestone (`M01`, `M02`, ...).

## 2. Architecture & Code Quality
- **Single Deployable Service:** Keep frontend (`client/`), backend (`server/`), and shared contracts (`shared/`) in one repo built into `dist/` and served by Express.
- **Strict TypeScript:** No `any` escapes unless unavoidable; validate all HTTP inputs and Gemini JSON outputs with `zod`.
- **Real Operations Only:** Every agent step logged in the investigation timeline must correspond to a real executed backend operation. Never simulate AI outputs or fake agent logs.
- **Deterministic First:** Use deterministic code for IDs, hashing, timestamps, duplicate checks, access control, and numeric bounds; use Gemini where language/vision reasoning adds value.
- **Fallback Resilience:** When `GEMINI_API_KEY` is absent (e.g., unit tests or unconfigured local runs), the shared Gemini service must fail gracefully or expose a clearly labeled fallback status — never crash the server or pretend fallback text is live Gemini output.

## 3. Security & Privacy Non-Negotiables
- Never expose `GEMINI_API_KEY` or server secrets to `client/`.
- Never commit `.env` or credential JSON files.
- Never return `privateEvidence` or claimant verification answers to unauthorized callers.
- Never allow AI to auto-approve ownership claims or account recovery; human/explicit authorization is mandatory.
- Never collect real government IDs (Aadhaar, PAN, passport, etc.) or biometric data.
- Never claim official police integration or real-time physical tracking.

## 4. UI / UX Rules
- Follow the light-theme design system from `references/index (6).html`:
  - Background `#f7f8fa`, surfaces `#ffffff`, borders `#e0e6ec`
  - Deep navy typography `#123a55` / `#182638`, teal primary accent `#08695e` / `#008675`
  - Accessible contrast, keyboard focus rings (`#4389d9`), responsive sidebar + mobile layout
  - Clear loading, empty, error, and success states; every visible control must work or state clearly if unavailable.

## 5. Verification Before Milestone Sign-Off
Before marking any task or milestone done:
1. Run `pnpm run typecheck`
2. Run `pnpm test`
3. Run `pnpm run build`
4. Update `TASKS.md` and `HANDOVER.md`.

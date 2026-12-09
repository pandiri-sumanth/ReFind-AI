# ReFind AI — Project Specification & Architecture

**Tagline:** Beyond Finding. Towards Recovery.  
**Hackathon:** PromptWars × NIAT Aurora Hackathon  
**Repo Structure:** Single-service TypeScript full-stack (`client/`, `server/`, `shared/`) deployable to Google Cloud Run.

---

## 1. Product Vision & Problem Statement

ReFind AI is an intelligent, accessible, situation-aware lost, found, theft assistance, and recovery platform powered by Google Gemini and Google Cloud.

Unlike basic listing boards, ReFind AI helps users regardless of technical knowledge, device availability, account access, or completeness of information. It handles real-world situations including:
- Lost items with or without photos, exact times, or locations
- Found items reported by Good Samaritans
- Suspected theft & authority assistance (police complaint drafts, official portal links such as Sanchar Saathi)
- Lost primary device / OTP lockout (guest reporting + secure recovery credentials)
- False claims, extortion/ransom demands, multiple-item loss, and assisted reporting for others

---

## 2. Feature Scope

### P0 — Mandatory Working Features
- Universal conversational AI assistant powered by Gemini (open-ended text + image attachments)
- Dynamic follow-up questions & situation triage (intent, urgency, known/missing info, next actions)
- Guest access (zero mandatory login) & assisted reporting
- Lost & found item reporting with image uploads & Gemini multimodal image analysis
- Deterministic + AI-assisted matching across description, category, color, location, timestamp, and image traits
- Explainable match scoring & autonomous potential match discovery
- Private ownership verification questions & human-in-the-loop claim approval
- Persistent in-app notifications & real-time case tracking
- Safe recovery workflow (safe meeting guidance, single-use handover codes)
- Duplicate & suspicious/fraudulent report protection
- Responsive, accessible light-theme UI
- Public Google Cloud Run deployment

### P1 — Competitive Innovations
- Theft assistance, police complaint draft generation & official service guidance
- Alternative account access using secure recovery credentials (no biometrics/gov IDs)
- Multiple-item reporting & institutional case management
- Multilingual AI assistance
- Secure single-use handover codes
- Real AI investigation activity timeline (backed by actual backend agent executions)
- Suspicious report review

### P2 — Documented Future Capabilities (Not Implemented)
- Official police database integration
- Government ID verification & biometric account recovery
- WhatsApp & SMS integration
- Physical help-desk network & external lost-and-found integrations
- Advanced offline access & preventive belongings registration

*Policy:* Never collect real government IDs or biometric data. Never claim official police integration.

---

## 3. Agentic Architecture

All agents share a central Gemini service (`server/services/gemini.ts`) and execute validated backend tools through a central **Workflow Coordinator** (`server/agents/coordinator.ts`). Deterministic logic handles scoring boosts, hashing, rate limits, duplicate checks, and state transitions.

1. **Conversation Agent** — Understands custom situations, classifies intent/urgency, detects language, asks dynamic follow-ups, routes actions.
2. **Reporting Agent** — Structures freeform text/conversation into validated lost/found reports (including multi-item splits).
3. **Vision Agent** — Analyzes uploaded images with Gemini multimodal to extract category, brand, color, markings, and safe non-sensitive traits.
4. **Matching Agent** — Compares lost vs. found reports using deterministic temporal/spatial/categorical scoring + Gemini semantic similarity and produces explainable match reasons.
5. **Verification Agent** — Generates safe private verification questions from hidden ownership evidence without leaking secrets, and evaluates claimant answers for human review (never auto-approves).
6. **Trust & Safety Agent** — Detects duplicates, spam, suspicious claims, extortion keywords, and flags reports for review without treating missing info as fraud.
7. **Authority Assistance Agent** — Guides theft response, generates structured police complaint drafts, and provides verified official service links (e.g., Sanchar Saathi, Cyber Crime portal).
8. **Notification Agent** — Persists actionable in-app notifications on match discovery, claim updates, verification requests, and recovery milestones.
9. **Recovery Agent** — Manages approved claim handovers, generates single-use recovery codes, and provides safety checklists.

---

## 4. Technical Stack & Security

- **Frontend:** React + TypeScript + Vite + Tailwind CSS + Lucide icons
- **Backend:** Node.js + Express + TypeScript + Zod + Multer + Helmet + Express Rate Limit
- **AI:** `@google/genai` (Google Gemini API, backend-only)
- **Persistence:** Abstraction layer (`server/storage/`) supporting:
  - `local` mode: isolated JSON/in-memory store with synthetic demo seed data (`.local-data/`)
  - `firestore` mode: Google Cloud Firestore for production Cloud Run
- **Security Rules:**
  - Gemini API keys strictly server-side (`process.env.GEMINI_API_KEY`)
  - Private ownership evidence never returned in public/match API responses
  - Signed/HttpOnly guest session tokens + recovery credential hashes (no plaintext secrets)
  - Prompt-injection guardrails & strict Zod validation on all Gemini JSON outputs
  - Human approval required for ownership claims and account recovery

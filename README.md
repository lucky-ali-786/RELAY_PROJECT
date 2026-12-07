# Relay

**Local-First AI Cold-Emailing Workspace for Indian Startup Founders**

[![Node.js](https://img.shields.io/badge/Node.js-22+-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![MongoDB](https://img.shields.io/badge/MongoDB-7-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Redis](https://img.shields.io/badge/Redis-BullMQ-DC382D?style=flat-square&logo=redis&logoColor=white)](https://redis.io/)
[![Ollama](https://img.shields.io/badge/Ollama-Llama_3.2-111113?style=flat-square&logo=ollama&logoColor=white)](https://ollama.com/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](https://www.docker.com/)

Relay is a cold-emailing tool built for reaching founders at Indian startups. Inspired by the workflow of [Mapped](https://mpped.com) but designed from scratch with a minimal dark UI and a local-first backend, it lets you upload a CV, pull out structured profile facts, find Indian founders you actually have something in common with, draft short personalized emails using a local LLM (`Ollama`), schedule follow-ups, and track replies—all in one Docker command with **$0 in paid API keys**.

> **Links:** [Methodology Doc (Google Doc)](ADD_YOUR_GOOGLE_DOC_LINK_HERE) · [Live Demo (Optional)](ADD_YOUR_HOSTED_LINK_OR_REMOVE)

---

## Core Engineering Highlights

- **Local Open-Weight AI (`Ollama` + Graceful Fallback):** Runs `llama3.2:3b` locally inside Docker (`ollama` + an auto-pulling `ollama-init` container) for CV fact extraction and email drafting. If the model is still downloading on first boot, a deterministic fallback takes over so the app never breaks.
- **Hybrid Matching (`60% Hard Facts + 40% Semantic`):** Pure vector search tends to match people on generic buzzwords. Relay weights concrete shared ground first—same college, overlapping tech stack, live open roles, and city—then blends in cosine similarity so every match has a real opening hook.
- **Async Queues & Dead Letter Queue (`BullMQ`):** Moves CV parsing (`cv-parse-queue`), LLM drafting (`email-draft-queue`), sending (`email-send-queue`), and delayed follow-ups (`followup-send-queue`) to a standalone worker backed by Docker Redis. Jobs that fail after 3 exponential-backoff attempts land in `email-dlq` and can be replayed with one click from the tracker.
- **Auto-Cancelling Follow-Ups:** Users can toggle a 3-, 5-, or 7-day follow-up right inside the composer. Before the delayed job fires, the worker re-checks MongoDB—if the thread was already marked `REPLIED` or `MEETING`, it cancels the follow-up automatically.
- **Hard `SAFE_MODE` Lock:** `SAFE_MODE=true` is enforced by default in the email worker so real founders are never emailed during testing. Every outbound email and follow-up redirects to `TEST_RECIPIENT_EMAIL` (or your own account email) with `[TEST - Intended for: founder@startup.in]` added to the subject.
- **ToS-Safe Startup Database & Live Roles:** Combines a curated Indian startup seed list with public `yc-oss/api` data, read-only public ATS JSON endpoints (Greenhouse, Lever, Ashby) for live open roles, and Node's built-in `dns.promises.resolveMx` for domain MX checks—no unauthorized scraping.
- **Security & Easy Access:** Supports Google OAuth 2.0 (`AES-256-GCM` encrypted tokens in MongoDB + `HttpOnly`, `SameSite=Lax` JWT cookies) alongside a 1-click **Demo User** login. Includes `sanitize-html` on the backend, `DOMPurify` on the frontend, Helmet CSP headers, tiered `express-rate-limit` windows, `%PDF` magic-byte upload checks, and `trust proxy` for Cloudflare.
- **Beyond Mapped:** Built in plain JavaScript with Tailwind CSS, Phosphor Icons (`@phosphor-icons/react`), and Lenis smooth scroll—adding clickable fact-grounding chips, a live word-count and spam-word linter, quick tone switching (`Direct`, `Warm`, `Brief`), and CSV export.

---

## System Architecture

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                 REACT CLIENT (Vite + Tailwind + Lenis + serve:3000)          │
│  • 5 Core Views: Profile/CV → Discover → Founder Drawer → Drafts → Tracker   │
│  • DOMPurify preview sanitization, live word/spam linter, Phosphor Icons     │
│  • Direct CORS requests (withCredentials: true) — no Nginx proxy needed      │
└──────────────────────────────────┬───────────────────────────────────────────┘
                                   │ HTTPS / REST (Cloudflare WAF Ready)
                                   ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                     EXPRESS.JS API SERVER (Node.js :5000)                    │
│  • Helmet CSP, trust proxy, tiered express-rate-limit (in-memory store)      │
│  • Google OAuth 2.0 (AES-256-GCM token encryption) + 1-Click Demo Auth       │
│  • Multer PDF filter (%PDF magic bytes, 2MB cap) + sanitize-html XSS guard   │
│  • Hybrid Matcher (60% hard-fact overlap + 40% cosine similarity)            │
└──────────────┬───────────────────────────────────────┬───────────────────────┘
               │ Mongoose ODM                          │ Enqueues Jobs
               ▼                                       ▼
┌──────────────────────────────┐        ┌──────────────────────────────────────┐
│         MONGODB 7            │        │       DOCKER REDIS 7 + BULLMQ        │
│  • users (encrypted tokens,  │        │  • cv-parse-queue                    │
│    fact chips, embeddings)   │        │  • email-draft-queue (concurrency 2) │
│  • startups (MX, openRoles)  │        │  • email-send-queue (3x exp backoff) │
│  • founders (tags, emails)   │        │  • followup-send-queue (delayed)     │
│  • outreaches (state, DLQ)   │        │  • email-dlq (poison-pill isolation) │
└──────────────┬───────────────┘        └──────────────────┬───────────────────┘
               │                                           │
               └───────────────────┬───────────────────────┘
                                   ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                 STANDALONE BULLMQ WORKER (server/src/worker.js)              │
│  1. Calls local Ollama (:11434, llama3.2:3b) for CV facts & grounded drafts  │
│  2. Enforces SAFE_MODE=true → routes Nodemailer (SMTP/Ethereal) to self only │
│  3. Auto-schedules delayed follow-up; aborts cleanly if status == REPLIED    │
│  4. Captures terminal failures → pushes payload/stack to email-dlq           │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## Product Flow

| Step | Screen | What Happens |
| :--- | :--- | :--- |
| **1. Background** | **Auth & My Profile** | Sign in with Google or click **Continue as Demo User**. Upload a PDF resume and answer 3 short questions. Extracted facts appear as editable **Fact Chips** (`education`, `skills`, `pastCompanies`, `projects`, `city`). |
| **2. Discovery** | **Discover** | Browse Indian startup founders ranked by hybrid score, with **"In common"** pills, sector/city/stage filters, and an **"Actively Hiring"** toggle pulled from public ATS boards. Select up to 5 founders at once. |
| **3. Context** | **Founder Drawer** | Slide-over panel showing the startup's overview, live open roles, founder background, inferred email with domain status, and a **Shared Ground** summary. |
| **4. Review & Send** | **Drafts Studio** | Async drafting via Ollama. Check which shared facts grounded the draft, switch tone (`Direct`, `Warm`, `Brief`), watch the word-count/deliverability linter, optionally turn on an auto-cancelling follow-up, and send a **Safe Test Email**. |
| **5. Tracking** | **Outreach Tracker** | Filter by `All`, `Scheduled`, `Sent`, `Follow-Up`, `Replied`, and `Needs Attention`. Update outcomes (marking `Replied` cancels pending follow-ups), retry failed jobs from the DLQ, or export to CSV. |

---

## Hybrid Matching & Grounded Drafting

To keep cold emails specific and prevent the LLM from inventing fake connections, Relay splits ranking into two parts:

1. **Hard-Fact Overlap (60% weight):**
   - Shared college / alma mater (`+28`)
   - Tech stack, domain, and project overlap with founder focus & open roles (`+22`)
   - Same city / hub (`+10`)
2. **Semantic Similarity (40% weight):**
   - Cosine similarity between the user profile vector and founder/startup vector computed directly in Node.js (runs in under 5 ms for 50–100 curated profiles, avoiding a separate vector DB at prototype scale; ready to migrate to MongoDB Atlas Vector Search or Qdrant past ~10k profiles).

Every match outputs a concrete `matchReasons[]` list. When drafting, Ollama runs at low temperature (`0.3`) and is prompted to stick strictly to the user's Fact Chips, the founder's bio, and `matchReasons[]`, keeping emails short (~65–105 words).

---

## Indian Startup Database & Founder Email Waterfall

### How the Data Is Sourced
- **Curated Seed (`server/src/data/indianStartupsSeed.json`):** Hand-picked Indian startups across AI, DevTools, FinTech, SaaS, and Consumer with public founder profiles.
- **Free Enrichment (`server/scripts/seedStartups.js`):**
  - Pulls public Y Combinator India metadata from `yc-oss/api` (`https://yc-oss.github.io/api/companies/all.json`).
  - Fetches live open roles from public read-only career JSON endpoints (Greenhouse, Lever, Ashby) without scraping restricted sites.
  - Runs `dns.promises.resolveMx(domain)` in Node.js to confirm the domain accepts mail and detect Google Workspace / Microsoft 365.

### 4-Stage Email-Finding & Verification Waterfall
Paying an enrichment API for every founder gets expensive fast, and raw Port-25 SMTP probing from cloud IPs gets blocked. In production, the pipeline uses a 4-stage waterfall:

1. **Public Check & Pattern Generation (`$0`):** Check public company pages respecting `robots.txt`; generate standard startup patterns (`first@domain`, `first.last@domain`, `f.last@domain`).
2. **DNS MX Pre-Filter (`$0`):** Run `dns.resolveMx` in Node.js to drop dead or invalid domains before spending anything.
3. **Bulk Verification & Catch-Alls:** Verify candidate patterns via bulk verifiers (e.g., MillionVerifier) and resolve catch-all Google Workspace domains via specialist tools (e.g., BounceBan).
4. **Paid Fallback (Misses Only):** Query paid finders (e.g., Hunter.io) only for the ~30–40% of founders not resolved in stages 1–3.

### Estimated Cost per 1,000 Founders
*Modeled from late-2026 published pricing, assuming ~35% of startup domains are catch-all or non-standard and need fallback lookup:*

| Approach | Est. Cost / 1,000 Founders | Breakdown |
| :--- | :--- | :--- |
| **Naive (Paid Finder + Verifier for All)** | **~$25 – $61** | Paid search + verification across all 1,000 contacts |
| **4-Stage Waterfall (Recommended)** | **~$11 – $20** | Stages 1–2: `$0` · Bulk Verify: `~$3–$8` · Fallback (~35%): `~$8–$12` |
| **Assignment Prototype (Curated Sample)** | **$0** | Node.js `dns.resolveMx` + pattern inference + free-tier sample checks |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite (Plain JS), Tailwind CSS, `@phosphor-icons/react`, `lenis`, `dompurify`, Axios, React Router, `serve` |
| **Backend API** | Node.js 22 (ESM, Plain JS), Express.js, Mongoose, Zod, `pdf-parse`, Multer, Helmet, `express-rate-limit`, `sanitize-html` |
| **Auth & Security** | Google OAuth 2.0, `HttpOnly` JWT Cookies, Node `crypto` (`AES-256-GCM` token encryption), Cloudflare-ready `trust proxy` |
| **Queues & Mail** | Docker Redis 7, BullMQ (`cv-parse`, `email-draft`, `email-send`, `followup-send`, `email-dlq`), Nodemailer (SMTP / Ethereal) |
| **AI & Matching** | Local Ollama (`llama3.2:3b`), Hybrid hard-fact + cosine similarity scorer, deterministic zero-key fallback |
| **Containers** | Multi-stage `node:22-alpine` Dockerfiles (non-root `USER node`), Docker Compose (7 services, no Nginx) |

---

## Project Structure

```text
relay-outreach/
├── client/
│   ├── Dockerfile              # 2-stage node:22-alpine build served via `serve` (:3000)
│   ├── index.html              # Plus Jakarta Sans + JetBrains Mono fonts
│   ├── src/
│   │   ├── components/         # Layout rail, FounderDrawer, DraftEditor, Linter
│   │   ├── pages/              # Login, Profile, Discover, Drafts, Outreach
│   │   └── services/           # Axios client (VITE_API_URL + withCredentials)
│   └── package.json
├── server/
│   ├── Dockerfile              # Multi-stage node:22-alpine (non-root USER node)
│   ├── scripts/
│   │   └── seedStartups.js     # Curated + yc-oss + ATS roles + DNS MX seeder
│   ├── src/
│   │   ├── config/             # MongoDB & Docker Redis (BullMQ) connections
│   │   ├── data/               # indianStartupsSeed.json
│   │   ├── middleware/         # Helmet, CORS, express-rate-limit, XSS & JWT auth
│   │   ├── models/             # User, Startup, Founder, Outreach schemas
│   │   ├── queues/             # BullMQ queues & Dead Letter Queue definitions
│   │   ├── routes/             # Auth, Profile, Discover/Match, Outreach routes
│   │   ├── services/           # Ollama llmService, matchingService, emailService
│   │   ├── index.js            # Express API entrypoint (:5000)
│   │   └── worker.js           # Standalone BullMQ consumer & DLQ handler
│   └── package.json
├── docker-compose.yml          # One-command stack (client, api, worker, mongo, redis, ollama)
└── .env.example                # Documented template (no committed secrets)
```

---

## Getting Started

### Prerequisites

- **Docker** & **Docker Compose** (`v2+`)
- ~6–8 GB free RAM recommended for running `llama3.2:3b` locally inside Ollama

### 1. Clone the Repository

```bash
git clone https://github.com/lucky-ali-786/relay-outreach.git
cd relay-outreach
```

### 2. Configure Environment Variables

```bash
cp .env.example .env
```

Everything works out of the box with **zero API keys** (Demo User mode + local Ollama + Ethereal preview URLs printed in worker logs). Add Google OAuth or Gmail SMTP in `.env` only if you want real Google Sign-In or real inbox delivery:

```env
# App URLs
CLIENT_URL=http://localhost:3000
APP_URL=http://localhost:3000
VITE_API_URL=http://localhost:5000

# Local Docker Infrastructure (defaults work automatically in Compose)
MONGODB_URI=mongodb://mongo:27017/relay
REDIS_URL=redis://redis:6379
OLLAMA_BASE_URL=http://ollama:11434
OLLAMA_MODEL=llama3.2:3b

# Security Secrets (generate fresh random values before deploying)
JWT_SECRET=replace_with_random_32_plus_char_secret
TOKEN_ENCRYPTION_KEY=replace_with_64_hex_char_32_byte_key

# Safety Lock (KEEP TRUE during evaluation)
SAFE_MODE=true
TEST_RECIPIENT_EMAIL=your_email@gmail.com
DEMO_FAST_FOLLOWUP=true

# Optional: Google OAuth 2.0 (leave blank to use 1-click Demo User)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Optional: Real Inbox Test Sending via Gmail App Password
# Leave blank to auto-use Ethereal preview URLs in worker logs
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM="Relay <your_email@gmail.com>"
```

### 3. Launch the Stack

```bash
docker compose up --build
```

On first boot:
- `ollama-init` waits for `ollama` to become healthy and pulls `llama3.2:3b` into the persistent `ollama_data` volume.
- `api` seeds the Indian startup & founder database automatically if MongoDB is empty.
- Open **`http://localhost:3000`** and click **Continue as Demo User** (or **Continue with Google**).

*(If you left SMTP blank, run `docker compose logs -f worker` to grab the clickable Ethereal preview link for each test send.)*

---

## API Overview

### Auth & Profile (`/api/auth`, `/api/profile`)
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/auth/google` | Public | Start Google OAuth 2.0 flow |
| `GET` | `/api/auth/google/callback` | Public | Encrypt OAuth tokens (`AES-256-GCM`), set `HttpOnly` JWT cookie |
| `POST` | `/api/auth/demo` | Public | Start instant Demo User session |
| `GET` | `/api/auth/me` | JWT | Fetch active session and profile facts |
| `POST` | `/api/auth/logout` | JWT | Clear `HttpOnly` auth cookie |
| `POST` | `/api/profile/resume` | JWT | Upload PDF (`%PDF` validated, max 2MB), extract facts & refresh embedding |
| `PUT` | `/api/profile/facts` | JWT | Edit or remove Fact Chips and context answers |

### Discovery, Drafting & Outreach (`/api/discover`, `/api/outreach`)
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/discover` | JWT | Ranked Indian founders with hybrid scores, `matchReasons`, and filters |
| `GET` | `/api/discover/:founderId` | JWT | Full founder timeline, startup context, open roles, and email status |
| `POST` | `/api/outreach/draft` | JWT | Queue async Ollama drafting jobs (single or batch up to 5) |
| `POST` | `/api/outreach/:id/redraft` | JWT | Re-draft with a different tone (`direct`, `warm`, `brief`) |
| `PATCH` | `/api/outreach/:id` | JWT | Save edited subject/body, follow-up settings, or outcome status |
| `POST` | `/api/outreach/:id/send` | JWT | Queue immediate or delayed Safe-Mode test send |
| `POST` | `/api/outreach/:id/retry` | JWT | Replay a failed (`Needs Attention`) job from the DLQ |
| `GET` | `/api/outreach/export` | JWT | Download outreach log as CSV |

---

## Testing Safety Locks, Follow-Ups & DLQ

1. **Safe-Mode Test Send:** Draft an email for any founder and click **Send Test Email**. Check `TEST_RECIPIENT_EMAIL` (or `worker` logs for an Ethereal link) and confirm the subject starts with `[TEST - Intended for: founder@startup.in]`—nothing is ever sent to the founder's real domain.
2. **Follow-Up Auto-Cancel:** Enable **Schedule automatic follow-up** with `DEMO_FAST_FOLLOWUP=true` (maps 3 days to ~30 seconds for testing). Send the email, then mark the row **Replied** in the Outreach Tracker before the timer hits; verify in `worker` logs that the follow-up is marked `CANCELLED` without sending.
3. **Dead Letter Queue & Retry:** Set an invalid `SMTP_PASS` temporarily and trigger a send. After 3 exponential-backoff retries, the job moves to `email-dlq` and shows **Needs Attention** in the UI. Fix `SMTP_PASS` (or leave it blank for Ethereal) and click **Retry send** to watch it recover.

---

## Author

**Lucky Ali**  
[Portfolio](https://lucky-ali.vercel.app/) · [GitHub](https://github.com/lucky-ali-786) · [LinkedIn](https://linkedin.com/in/lucky-ali-82b499331)

## License

This project is licensed under the MIT License.

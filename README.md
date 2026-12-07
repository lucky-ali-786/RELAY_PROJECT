# Relay

**Local-First AI Cold-Emailing Workspace for Indian Startup Founders**

[![Node.js](https://img.shields.io/badge/Node.js-22+-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![MongoDB](https://img.shields.io/badge/MongoDB-7-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Redis](https://img.shields.io/badge/Redis-BullMQ-DC382D?style=flat-square&logo=redis&logoColor=white)](https://redis.io/)
[![Ollama](https://img.shields.io/badge/Ollama-Llama_3.2-111113?style=flat-square&logo=ollama&logoColor=white)](https://ollama.com/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](https://www.docker.com/)

Relay is a cold-emailing tool built for reaching founders at Indian startups. Inspired by the workflow of [Mapped](https://mpped.com) and designed from scratch with a minimal dark UI and a local-first backend, it lets you upload a CV, extract structured profile facts, find Indian founders you genuinely have something in common with, draft short personalized emails using a local LLM (`Ollama`), schedule follow-ups, and track replies with **$0 in paid API keys**.

> **Methodology Doc:** [Read the Full Methodology Document (Google Drive)](https://drive.google.com/file/d/1hQ3VC10OG79bRT7DpdW7lNjddOfVkrVj/view?usp=drive_link)

---

## Core Engineering Highlights

- **Local Open-Weight AI (`Ollama` + Graceful Fallback):** Runs `llama3.2:3b` locally inside Docker (`ollama` + an auto-pulling `ollama-init` container) for CV fact extraction and email drafting. If the model is still downloading on first boot, a deterministic fallback takes over so the app stays usable.
- **Hybrid Matching (`60% Hard Facts + 40% Semantic`):** Pure vector search tends to match people on generic buzzwords. Relay weights concrete shared ground first (same college, overlapping tech stack, live open roles, and city), then blends in cosine similarity so every match has a real opening hook.
- **Async Queues & Dead Letter Queue (`BullMQ`):** Moves CV parsing (`cv-parse-queue`), LLM drafting (`email-draft-queue`), sending (`email-send-queue`), and delayed follow-ups (`followup-send-queue`) to a standalone worker (`backend/src/worker.js`) backed by Docker Redis. Jobs that fail after 3 exponential-backoff attempts land in `email-dlq` and can be replayed with one click from the tracker.
- **Auto-Cancelling Follow-Ups:** Users can toggle a 3-, 5-, or 7-day follow-up right inside the composer. Before the delayed job fires, the worker re-checks MongoDB. If the thread was already marked `REPLIED` or `MEETING`, it cancels the follow-up automatically.
- **Hard `SAFE_MODE` Lock:** `SAFE_MODE=true` is enforced by default in the email worker so real founders are not emailed during testing. Every outbound email and follow-up redirects to `TEST_RECIPIENT_EMAIL` (or your own account email) with `[TEST - Intended for: founder@startup.in]` added to the subject.
- **ToS-Safe Startup Database & Live Roles:** Combines a curated Indian startup seed list with public `yc-oss/api` data, read-only public ATS JSON endpoints (Greenhouse, Lever, Ashby) for live open roles, and Node's built-in `dns.promises.resolveMx` for domain MX checks without unauthorized scraping.
- **Security & Easy Access:** Supports Google OAuth 2.0 (`AES-256-GCM` encrypted tokens in MongoDB + `HttpOnly`, `SameSite=Lax` JWT cookies) alongside a 1-click **Demo User** login. Includes `sanitize-html` on the backend, `DOMPurify` on the frontend, Helmet CSP headers, IPv6-safe `express-rate-limit` windows (`ipKeyGenerator`), `%PDF` magic-byte upload checks, and `trust proxy` support.
- **Beyond Mapped:** Built with React, Tailwind CSS, Phosphor Icons (`@phosphor-icons/react`), and Lenis smooth scroll, adding clickable fact-grounding chips, a live word-count and spam-word linter, quick tone switching (`Direct`, `Warm`, `Brief`), and CSV export.

---

## System Architecture

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                REACT CLIENT (frontend/ · Vite Dev Server :5173)              │
│  • 5 Core Views: Profile/CV -> Discover -> Founder Drawer -> Drafts -> Track │
│  • DOMPurify preview sanitization, live word/spam linter, Phosphor Icons     │
│  • Direct CORS requests (withCredentials: true) to http://localhost:5000     │
└──────────────────────────────────┬───────────────────────────────────────────┘
                                   │ HTTP / REST
                                   ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│              EXPRESS.JS API SERVER (backend/src/index.js · :5000)            │
│  • Helmet CSP, trust proxy, IPv6-safe express-rate-limit (ipKeyGenerator)    │
│  • Google OAuth 2.0 (AES-256-GCM token encryption) + 1-Click Demo Auth       │
│  • Multer PDF filter (%PDF magic bytes, 2MB cap) + sanitize-html XSS guard   │
│  • Hybrid Matcher (60% hard-fact overlap + 40% cosine similarity)            │
└──────────────┬───────────────────────────────────────┬───────────────────────┘
               │ Mongoose ODM (127.0.0.1:27017)        │ Enqueues Jobs (127.0.0.1:6379)
               ▼                                       ▼
┌──────────────────────────────┐        ┌──────────────────────────────────────┐
│     DOCKER: MONGODB 7        │        │     DOCKER: REDIS 7 + BULLMQ         │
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
│               STANDALONE BULLMQ WORKER (backend/src/worker.js)               │
│  1. Calls Docker Ollama (127.0.0.1:11434, llama3.2:3b) for CV & drafts       │
│  2. Enforces SAFE_MODE=true -> routes Nodemailer (SMTP/Ethereal) to self     │
│  3. Auto-schedules delayed follow-up; aborts cleanly if status == REPLIED    │
│  4. Captures terminal failures -> pushes payload/stack to email-dlq          │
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
   - Cosine similarity between the user profile vector and founder/startup vector computed directly in Node.js (runs in under 5 ms for 45 to 100 curated profiles, avoiding a separate vector DB at prototype scale; ready to migrate to MongoDB Atlas Vector Search or Qdrant past ~10k profiles).

Every match outputs a concrete `matchReasons[]` list. When drafting, Ollama runs at low temperature (`0.3`) and is prompted to stick strictly to the user's Fact Chips, the founder's bio, and `matchReasons[]`, keeping emails short (~65 to 105 words).

---

## Indian Startup Database & Founder Email Waterfall

### How the Data Is Sourced
- **Curated Seed (`backend/src/data/indianStartupsSeed.json`):** Hand-picked Indian startups across AI, DevTools, FinTech, SaaS, and Consumer with public founder profiles.
- **Free Enrichment (`backend/scripts/seedStartups.js`):**
  - Cross-checks public Y Combinator India metadata from `yc-oss/api` (`https://yc-oss.github.io/api/companies/all.json`).
  - Fetches live open roles from public read-only career JSON endpoints (Greenhouse, Lever, Ashby) without scraping restricted sites.
  - Runs `dns.promises.resolveMx(domain)` in Node.js to confirm the domain accepts mail and detect Google Workspace / Microsoft 365.

### 4-Stage Email-Finding & Verification Waterfall
Paying an enrichment API for every founder gets expensive fast, and raw Port-25 SMTP probing from cloud IPs gets blocked. In production, the pipeline uses a 4-stage waterfall:

1. **Public Check & Pattern Generation (`$0`):** Check public company pages respecting `robots.txt`; generate standard startup patterns (`first@domain`, `first.last@domain`, `f.last@domain`).
2. **DNS MX Pre-Filter (`$0`):** Run `dns.resolveMx` in Node.js to drop dead or invalid domains before spending anything.
3. **Bulk Verification & Catch-Alls:** Verify candidate patterns via bulk verifiers (e.g., MillionVerifier) and resolve catch-all Google Workspace domains via specialist tools (e.g., BounceBan).
4. **Paid Fallback (Misses Only):** Query paid finders (e.g., Hunter.io) only for the ~30 to 40% of founders not resolved in stages 1 to 3.

### Estimated Cost per 1,000 Founders
*Modeled from late-2026 published pricing, assuming ~35% of startup domains are catch-all or non-standard and need fallback lookup:*

| Approach | Est. Cost / 1,000 Founders | Breakdown |
| :--- | :--- | :--- |
| **Naive (Paid Finder + Verifier for All)** | **~$25 to $61** | Paid search + verification across all 1,000 contacts |
| **4-Stage Waterfall (Recommended)** | **~$11 to $20** | Stages 1 to 2: `$0` · Bulk Verify: `~$3 to $8` · Fallback (~35%): `~$8 to $12` |
| **Assignment Prototype (Curated Sample)** | **$0** | Node.js `dns.resolveMx` + pattern inference + free-tier sample checks |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite, Tailwind CSS, `@phosphor-icons/react`, `lenis`, `dompurify`, Axios, React Router |
| **Backend API** | Node.js 22 (ESM), Express.js, Mongoose, `pdf-parse`, Multer, Helmet, `express-rate-limit`, `sanitize-html` |
| **Auth & Security** | Google OAuth 2.0, `HttpOnly` JWT Cookies, Node `crypto` (`AES-256-GCM` token encryption), Cloudflare-ready `trust proxy` |
| **Queues & Mail** | Docker Redis 7, BullMQ (`cv-parse`, `email-draft`, `email-send`, `followup-send`, `email-dlq`), Nodemailer (SMTP / Ethereal) |
| **AI & Matching** | Docker Ollama (`llama3.2:3b`), Hybrid hard-fact + cosine similarity scorer, deterministic zero-key fallback |
| **Infrastructure** | Docker Compose for backing services (`mongo`, `redis`, `ollama`, `ollama-init`) + standalone local Node.js & Vite processes |

---

## Project Structure

```text
relay-outreach/
├── backend/
│   ├── scripts/
│   │   └── seedStartups.js     # Curated + yc-oss + ATS roles + DNS MX seeder
│   ├── src/
│   │   ├── config/             # Env loader, MongoDB, Redis & repository helpers
│   │   ├── data/               # indianStartupsSeed.json
│   │   ├── middleware/         # Helmet CSP, CORS, IPv6 rate-limit, XSS & JWT auth
│   │   ├── models/             # User, Startup, Founder, Outreach schemas
│   │   ├── queues/             # BullMQ queues & Dead Letter Queue definitions
│   │   ├── routes/             # Auth, Profile, Discover/Match, Outreach routes
│   │   ├── services/           # Ollama llmService, matchingService, emailService
│   │   ├── index.js            # Express API server entrypoint (:5000)
│   │   └── worker.js           # Standalone BullMQ consumer & DLQ handler
│   └── package.json
├── frontend/
│   ├── index.html              # Plus Jakarta Sans + JetBrains Mono fonts
│   ├── src/
│   │   ├── components/         # Layout rail, FounderDrawer, DraftEditor, Linter
│   │   ├── pages/              # Login, Profile, Discover, Drafts, Outreach
│   │   └── services/           # Axios client (VITE_API_URL + withCredentials)
│   └── package.json
├── docker-compose.yml          # Docker containers for mongo, redis, ollama & ollama-init
├── vite.config.js
├── tsconfig.json
├── metadata.json
├── bun.lock
└── README.md
```

---

## Getting Started (Local Dev + Docker Infrastructure)

Relay runs its backing infrastructure (**MongoDB 7**, **Redis 7**, and **Ollama**) inside Docker while running the **Backend API**, **BullMQ Worker**, and **Vite Frontend** directly on your local machine for fast iteration and easy log inspection.

### Prerequisites

- **Node.js 22+** and **npm** (or **Bun**)
- **Docker Desktop** & **Docker Compose** (`v2+`)
- ~6 to 8 GB free RAM recommended for running `llama3.2:3b` locally inside Ollama

### 1. Clone the Repository

```bash
git clone [https://github.com/lucky-ali-786/relay-outreach.git](https://github.com/lucky-ali-786/relay-outreach.git)
cd relay-outreach
```

### 2. Configure Environment Variables

Create `backend/.env` (pointing to `127.0.0.1` so your local Node processes connect to the Docker containers):

```env
NODE_ENV="development"
PORT="5000"
API_URL="http://localhost:5000"
CLIENT_URL="http://localhost:5173"

# Safety Lock (KEEP TRUE during evaluation)
SAFE_MODE="true"
TEST_RECIPIENT_EMAIL="your_email@gmail.com"
DEMO_FAST_FOLLOWUP="true"

# Docker Services Exposed on Host Ports
MONGODB_URI="mongodb://127.0.0.1:27017/relay"
REDIS_URL="redis://127.0.0.1:6379"
OLLAMA_BASE_URL="[http://127.0.0.1:11434](http://127.0.0.1:11434)"
OLLAMA_MODEL="llama3.2:3b"

# Security Secrets (replace with fresh random values)
JWT_SECRET="replace_with_random_32_plus_char_secret"
TOKEN_ENCRYPTION_KEY="replace_with_64_hex_char_32_byte_key"

# Optional: Google OAuth 2.0 (leave blank to use 1-click Demo User)
GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""

# Optional: Real Inbox Test Sending via Gmail App Password
# Leave SMTP_HOST/USER/PASS blank to auto-use Ethereal preview URLs in worker logs
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="587"
SMTP_USER=""
SMTP_PASS=""
SMTP_FROM="Relay <your_email@gmail.com>"
```

Create `frontend/.env`:

```env
VITE_API_URL="http://localhost:5000"
```

### 3. Start MongoDB, Redis, and Ollama via Docker

From the project root (make sure Docker Desktop is running):

```bash
docker compose up -d mongo redis ollama ollama-init
```

On first boot, wait for `ollama-init` to finish pulling `llama3.2:3b`:

```bash
docker compose logs -f ollama-init
```

Press `Ctrl+C` once the logs report the model is ready. Run `docker compose ps` to confirm `mongo` (`27017:27017`), `redis` (`6379:6379`), and `ollama` (`11434:11434`) are running.

### 4. Install Dependencies

```bash
cd backend && npm install
cd ../frontend && npm install
```

### 5. Run Backend API, BullMQ Worker, and Frontend (3 Terminals)

Open three terminals from the project root:

**Terminal 1: Backend API Server (`http://localhost:5000`)**
```bash
cd backend
node src/index.js
```
*(On first boot, the server connects to MongoDB and Redis and seeds the 45 Indian startups and founders automatically.)*

**Terminal 2: Standalone BullMQ Worker**
```bash
cd backend
node src/worker.js
```

**Terminal 3: Frontend Dev Server (`http://localhost:5173`)**
```bash
cd frontend
npm run dev
```

### 6. Verify Everything Is Running

- Open **`http://localhost:5000/api/health`** and verify `"ok": true`, `"storage": "mongodb"`, and `"queue": "redis"`.
- Open **`http://localhost:5173`** and click **Continue as Demo User** (or **Continue with Google** if OAuth is configured).
- If you left SMTP blank, watch **Terminal 2** (`worker.js`) for clickable Ethereal email preview links on every test send.

To stop the Docker containers later (while preserving your MongoDB data and Ollama model):

```bash
docker compose down
```

---

## API Overview

### Auth & Profile (`/api/auth`, `/api/profile`)
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/auth/google/url` | Public | Generate Google OAuth 2.0 login URL |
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

1. **Safe-Mode Test Send:** Draft an email for any founder and click **Send Test Email**. Check `TEST_RECIPIENT_EMAIL` (or Terminal 2 `worker.js` logs for an Ethereal link) and confirm the subject starts with `[TEST - Intended for: founder@startup.in]`. Nothing is sent to the founder's real domain.
2. **Follow-Up Auto-Cancel:** Enable **Schedule automatic follow-up** with `DEMO_FAST_FOLLOWUP=true` (maps 3 days to ~30 seconds for testing). Send the email, then mark the row **Replied** in the Outreach Tracker before the timer hits. Verify in Terminal 2 (`worker.js`) that the follow-up is marked `CANCELLED` without sending.
3. **Dead Letter Queue & Retry:** Set an invalid `SMTP_PASS` temporarily and trigger a send. After 3 exponential-backoff retries, the job moves to `email-dlq` and shows **Needs Attention** in the UI. Fix `SMTP_PASS` (or leave it blank for Ethereal) and click **Retry send** to watch it recover.

---

## Author

**Lucky Ali**  
[Portfolio](https://lucky-ali.vercel.app/) · [GitHub](https://github.com/lucky-ali-786) · [LinkedIn](https://linkedin.com/in/lucky-ali-82b499331)

## License

This project is licensed under the MIT License.

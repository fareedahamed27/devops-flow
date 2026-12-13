# RelationSync — Senior Engineering Review

*Reviewed 2026-12-12 against `main` @ `43d2a52`.*

**Method.** All four app images were built from the repo's Dockerfiles (backend prod/dev, frontend prod/dev) and run in an isolated local stack with Postgres 17 and `database/init.sql`, using dummy secrets so no real email or LLM calls went out. Every API flow was exercised end to end through the prod nginx container, then load-tested with ApacheBench. Page loads were measured in a real browser.

**Bottom line.** The app isn't slow because of the database or the server size. It's slow because of a few specific things in the code: password hashing blocks the event loop, Gmail and the LLM are called inline inside HTTP requests, answers are saved on every keystroke, and the dev site is served by an unbundled Vite dev server. Beyond the lag, **the AI is never actually called**: every report users have received is canned fallback text. Secrets are also baked into the Docker images in ECR. Fix those before anything else.

---

## Fix status (2026-12-12)

The Phase 0 items below are fixed in the working tree (not committed yet). They were verified on a rebuilt local stack with an end-to-end suite (25/25 checks passed) and a browser run.

| Issue | Before | After |
|---|---|---|
| AI reports | Never called the model (`ReferenceError`) | Model is called; fallback only on a real failure, and labelled `static-fallback` |
| Multiple-choice answers | Wrong option ids; dropped from the AI prompt | Server maps option text → id; included in the prompt; migration repairs old rows |
| Signup with `john.doe@…` | 400 error | Works; username generated server-side |
| Register / pair-ID / pair-connect | 1.4–2.4 s | ~330 ms / 6 ms / 8 ms (emails sent in the background) |
| 40 concurrent logins | `/health` p95 10.7 s | Max event-loop stall 32 ms; ~4× login throughput (native `bcrypt`) |
| Typing a 67-char answer | 67 requests | 1 request (debounced, flushed on Next/Complete) |
| Login brute force | Unlimited | 429 after 10 failures / 15 min; pairing, AI and chat are also limited |
| Secrets in images | `.env.prod` / `.env.dev` baked in | Excluded; containers run as non-root |
| Error responses / CORS | Stack traces; any origin | No stacks; explicit origin allow-list |
| Stranger profiles (`/api/users/:id`) | Anyone's | Only yourself or your partner |
| Prod bundle | 460 KB, no gzip, no caching | ~130 KB gzipped, immutable asset caching, lazy-loaded pages |
| Dev site first load | 251 requests, FCP 6.5 s | 25 requests, FCP 1.7 s |
| Profile page pair requests | 404 | Works |
| npm audit (prod deps) | 17 backend + 6 frontend vulns | 0 + 0 |
| `init.sql` | Started with `DROP TABLE` | Refuses to run on an existing DB; changes go in `database/migrations/` |
| Jenkins | Full rebuild every time; Trivy never blocked; no approval | Layer cache kept; CRITICAL CVEs block prod; approval gate with Slack ping |
| Dead code | ~5,500 commented lines | Removed (still in git history) |

**Still to do by hand on the servers:** rotate all secrets, run `database/migrations/001_performance_and_integrity.sql` (take a backup first), set `NODE_ENV=production` for the prod backend, and check whether dev uses the prod DB (§2.7).

---

## 1. Measured results

| Flow | Measured | Why |
|---|---|---|
| `POST /auth/register` | **1.4 – 2.4 s** | Awaits Gmail SMTP before responding |
| `POST /pair/generate-id` | **2.0 s** | Awaits Gmail SMTP |
| `POST /pair/connect` | **2.1 s** | Awaits **two** SMTP sends one after the other |
| `POST /ai/generate-report` | **2.0 s**, returns canned text | `ReferenceError` → 2 failed "attempts" + 2 s sleep → static fallback |
| `POST /chatbot/message` | **1.6 s**, returns canned text | 2 attempts + 1.5 s sleep, no timeout |
| `POST /auth/login` (1 user) | 307 ms | bcryptjs cost 12, pure JS |
| **40 concurrent logins** | **3.6 logins/s; p50 11.2 s** | bcryptjs hogs the single Node thread |
| `/health` **while logins run** | **p95 10.7 s** (baseline 1–3 ms) | Every user stalls when a few people log in |
| Typing one 118-char answer | **118 HTTP requests** (~470 DB queries) | `onChange` → save on every keystroke |
| `GET /api/questions` @ c=50 | 1,800 req/s, p99 64 ms | Fine |
| `GET /api/pair/status` @ c=50 | 2,000 req/s, p99 36 ms | Fine |
| Prod frontend (nginx) first load | 6 requests, **460 KB uncompressed**, FCP 0.85 s on localhost | No gzip, no cache headers, no route splitting |
| **Dev frontend (Vite dev server)** | **251 requests, 4.0 MB, FCP 6.5 s on localhost** | 217 separate `lucide-react` modules; far worse over the internet |

Postgres and nginx are nowhere near their limits. **The bottleneck is the Node process.**

---

## 2. P0: broken or dangerous (fix this week)

### 2.1 The AI never runs: every report is fake
`backend/controllers/ai.controller.js:2929` and `:3085` log `${OLLAMA_MODEL}`, but that JS variable is never declared (it exists only as an env var). Every attempt throws `ReferenceError: OLLAMA_MODEL is not defined` *before* calling OpenRouter. After 2 tries and a 2 s sleep, users get *"Unable to generate AI analysis at this time…"*, and it's saved as `ai_provider: 'ollama-mistral'`.
Confirmed in the logs and in `ai_reports`. **Fix:** use `process.env.OPENROUTER_MODEL` in the log line, or delete it.

### 2.2 Secrets are baked into every Docker image pushed to ECR
`backend/.dockerignore` and `frontend/.dockerignore` only exclude `.env`. `.env.dev` and `.env.prod` get copied by `COPY . .`. I confirmed `/app/.env.prod` and `/app/.env.dev` exist inside the built `backend:prod` image. Anyone who can pull the image gets the **OpenRouter key, Gmail app password, JWT secret and DB password**.
**Fix:** add `.env*` and `!.env.example` to both `.dockerignore` files, **rotate every secret**, and inject secrets at runtime (AWS SSM Parameter Store / Secrets Manager).

### 2.3 Signup fails for many real users
`AuthContext.tsx:94` derives `username = email.split('@')[0]`, and `validation.middleware.js:20` requires `alphanum()`.
- `john.doe@gmail.com`, `a-b@x.com` and `a+b@x.com` all get **400 Validation error** (confirmed).
- `alex@gmail.com` and `alex@yahoo.com` collide: the second one gets "Username or email already exists" (confirmed).

The UI only shows a generic failure. **Fix:** let users pick a username, or generate a unique one on the server.

### 2.4 Questionnaire data is corrupted, and multiple-choice answers never reach the AI
- `Questionnaire.tsx` sends `selected_option_id = options.indexOf(value) + 1`, but `question_options.id` is a **global** serial. For example, picking option 2 on Q8 stores id `2`, which is *"One person dominates…"* from **Q3**.
- `ai.controller.js:2880` filters `r.type === 'multiple_choice'`, but the DB stores `'multiple-choice'`. All MC answers are silently dropped from the prompt.
- The questions are hard-coded in `frontend/src/data/questions.ts` and only *assumed* to match DB IDs 1–40. `GET /api/questions` exists but the UI never calls it.

**Fix:** have the UI load questions and option IDs from `/api/questions`, send the real option id, and fix the type string.

### 2.5 Production runs as `NODE_ENV=development`
Both `.env.dev` and `.env.prod` set `NODE_ENV=development`. In `app.js` that means **CORS accepts any origin** and the error handler **returns stack traces** to clients.

### 2.6 No rate limiting, and pairing has no consent
`express-rate-limit` is in `package.json` but never used. In testing, 30 wrong-password logins in a row were all processed. Combined with:
- a 5-character pair code (`Math.random`, 36⁵ ≈ 60 M possibilities),
- `/pair/connect` pairing **instantly, without the other person accepting**, and returning their **email**,
- couple reports built from the partner's private analysis,

…an attacker can brute-force codes, attach themselves to strangers, and read intimate relationship data. In this domain, that's the kind of incident that ends a company.
**Fix:** rate-limit `/auth/*` and `/pair/*`, use longer codes from `crypto.randomInt`, and require the partner to accept (the `pair_requests` table already exists).

### 2.7 Other security issues
- **IDOR:** `GET /api/users/:id` returns any user's name, age, gender and relationship status to any logged-in user. IDs are sequential.
- **Postgres ports are published** (`5432:5432`, `5433:5432`) on the host. The security group is the only thing protecting them.
- **Dev probably talks to the prod DB:** both compose files live in the same directory, so they share one Compose project and network. The dev `DATABASE_URL` points at host `postgres`, which is the `container_name` of the **prod** DB (`postgres-dev` is the dev one). *Check on EC2:* `docker exec backend-dev getent hosts postgres`.
- **`init.sql` starts with `DROP TABLE … CASCADE`** and `\c fareed`, and it's mounted into the prod DB container. It only runs on an empty volume, but one manual run wipes prod. Replace it with migrations.
- `tls.rejectUnauthorized: false` on SMTP and the DB; `StrictHostKeyChecking=no` in Jenkins.
- JWT is kept in `localStorage` for 7 days, with no refresh and no revocation.
- **PII in logs:** `chatbot.controller.js:227` logs the full request body (people's relationship confessions), and `morgan('combined')` logs everything else.
- Containers run as root.
- `npm audit --omit=dev`: **backend 17 vulns (1 critical, 12 high)**, **frontend 6 (1 critical, 4 high)**.

### 2.8 The pipeline doesn't match the README
- Trivy runs with `--exit-code 0` (never blocks) but Slack says *"no HIGH/CRITICAL CVEs found"*.
- The README promises a **manual approval gate** for prod. `Jenkinsfile.prod` has none.
- `Jenkinsfile.prod` sets `EC2_HOST = ubuntu@dev.tippu.dpdns.org`, and deploys `docker-compose.ec2.*.yml`, which isn't in the repo.
- `docker builder prune -af` + `--no-cache` on every build throws away all layer cache, so every build is slow for no benefit.

---

## 3. P1: performance fixes (where the lag comes from)

| # | Fix | Where | Expected effect |
|---|---|---|---|
| 1 | Replace `bcryptjs` with native `bcrypt` or `argon2` (runs on the libuv threadpool); set `UV_THREADPOOL_SIZE`; run ≥2 Node processes per box | `auth.controller.js` | Login stops freezing the whole API; ~10× login throughput |
| 2 | Send email **after** responding, via a queue (BullMQ/SQS), and move off Gmail to SES / Postmark / Resend (Gmail caps at ~500/day) | auth, pair controllers | Register/pair: 2 s → ~20 ms |
| 3 | Make AI report generation **asynchronous**: return `202 {jobId}`, process in a worker, push status via SSE or polling. Add timeouts (`AbortSignal.timeout`) and an idempotency key | `ai.controller.js` | No 30–60 s hanging requests; double-clicks don't double-bill |
| 4 | **Stream** chatbot responses (SSE) and add a request timeout; drop the 1.5 s sleep | `chatbot.controller.js` | First token in <1 s instead of waiting for the full reply |
| 5 | Debounce autosave (≈800 ms) or save on blur/Next; use a single `INSERT … ON CONFLICT (session_id, question_id) DO UPDATE` | `Questionnaire.tsx`, `questionnaire.controller.js` | ~100× fewer requests; no duplicate-answer races |
| 6 | Add missing indexes: `user_questionnaire_sessions(user_id, status)`, `ai_reports(user_id, created_at DESC)`, `ai_reports(session_id)` unique, `couples(partner_b_id)`, `question_responses(session_id, question_id)` unique | `init.sql` → migrations | Login, `me` and pair-status stay fast as tables grow |
| 7 | Merge the 3–4 sequential queries in `login` / `getMe` / `getPairStatus` into one query each | controllers | Fewer DB round-trips per page view |
| 8 | nginx: `gzip on` (or brotli), `Cache-Control: public, max-age=31536000, immutable` on `/assets/`, `no-cache` on `index.html` | `frontend/nginx.conf` | 460 KB → ~140 KB first load; repeat visits ~0 KB |
| 9 | Route-level code splitting with `React.lazy` (framer-motion only where it's used) | `App.tsx` | Smaller landing-page bundle |
| 10 | **Stop serving the Vite dev server publicly.** Serve a built bundle for dev too, and remove `optimizeDeps.exclude: ['lucide-react']` | `Dockerfile.dev`, `vite.config.ts` | Dev site: 251 requests / 6.5 s → ~6 requests / <1 s |
| 11 | Don't flip the global `isLoading` during login/register. It unmounts the form and shows a full-screen spinner | `AuthContext.tsx` | Removes the "flash" on login |
| 12 | Graceful shutdown (`server.close()` + `pool.end()`), a backend healthcheck in compose, rolling/blue-green deploys | `server.js`, compose | No dropped requests on each deploy |
| 13 | Shared axios instance with an auth interceptor and a 401 handler, instead of reading `localStorage` in ~20 call sites | frontend | Less duplicated code; consistent error handling |

---

## 4. Code health

- **~5,500 lines of commented-out code**: `ai.controller.js` (2,468 of 3,386 lines), `Questionnaire.tsx` (1,118 of 1,711), `Dashboard.tsx` (593), `emailService.js` (421), `Pair.tsx` (356), `pair.controller.js` (257), `chatbot.controller.js` (168), `App.tsx` (116). There's also a stray `controllers/ai.controller.oldjunk,js`. Git already keeps history, so delete them.
- **Unused dependencies:** `@supabase/supabase-js`, `openai`, `@google/generative-ai`, `uuid`, `express-rate-limit` (wire this one up instead). The Supabase docs and migrations don't match the app, which uses raw `pg`.
- `ai.controller.js` is an ES module inside a CommonJS package. It only loads because of Node 22's `require(esm)` auto-detection, which is fragile.
- **Profile page is broken:** it calls `/api/pair-requests/incoming` (**404**, confirmed). The real route is `/api/users/pair-requests/incoming`.
- `getPairStatus` / couple reports use `rows[0]`, but nothing stops a user from being in several couples.
- The chatbot trusts `userId` from the request body instead of `req.user`.
- **Zero tests** (`"test": "exit 1"`) and no lint step in CI.
- The landing page says *"Trusted by 10,000+ Couples"*. Remove it until it's true; it's a consumer-protection risk.

---

## 5. Roadmap to a global product

### Phase 0: this week (stop the bleeding)
Fix §2.1–2.6, rotate secrets, set `NODE_ENV=production`, add rate limits, fix the Profile route, gzip + cache headers, debounce autosave, async email.

### Phase 1: reliable at 10k users
- **Async AI pipeline:** Redis + BullMQ workers, job status, retries with backoff, per-user cost caps, response caching.
- **Database:** migrations (node-pg-migrate / Prisma / Drizzle), managed Postgres (RDS / Neon) with backups and point-in-time recovery, separate dev and prod databases on separate hosts.
- **Deploys:** immutable image tags (git SHA, not `:latest`), healthchecks, rolling deploys, a real approval gate, Trivy that actually fails the build.
- **Observability:** structured logs (pino) with PII redaction, Sentry, metrics (Prometheus/Grafana or CloudWatch), OpenTelemetry tracing, uptime alerts.
- **Tests:** API integration tests (supertest against a Postgres container), a Playwright happy-path test, both gating CI.
- **Code:** TypeScript on the backend; split `Questionnaire.tsx`.

### Phase 2: global scale
- **Frontend:** serve from S3 + CloudFront (or Cloudflare Pages; Cloudflare already manages your DNS).
- **API:** stateless containers on ECS Fargate / EKS with autoscaling across availability zones; Postgres read replicas.
- **Data residency and compliance:** relationship and mental-health data is *special-category* data under GDPR and sensitive under India's DPDP Act. You need encryption at rest, explicit consent, data export/delete, a DPA with your LLM provider, and regional storage (EU / IN / US).
- **Internationalization:** the prompts hard-code "Indian cultural dynamics". Make culture, language and region profile settings, use i18n for the UI, and ask the LLM to answer in the user's language.
- **LLM layer:** a gateway with provider fallback, prompt versioning, an evaluation suite, and **safety handling**: detect self-harm, abuse or crisis signals and surface local helplines. In this domain that's a must-have, not a nice-to-have. Move off the `:free` model tier for production.
- **Business plumbing:** payments (Stripe / Razorpay), product analytics (PostHog), feature flags, accessibility (WCAG AA), PWA or React Native mobile app.

### Feature opportunities already sitting in the schema
`repair_actions`, `sync_sessions`, `notifications` and `pair_requests` tables exist but aren't used by the UI. Natural next features:
- **Consent-based pairing** (fixes §2.6 too).
- **Chatbot with memory**, grounded in the user's own report and conversation history. Today it's stateless and generic.
- **Progress over time:** retake the questionnaire monthly and chart score trends.
- **Daily or weekly check-ins** (`sync_sessions`) and assigned **repair actions** for both partners, with push/email nudges.
- **B2B channel:** a therapist/counselor dashboard (the `counselor_notes` field is already generated).

## Phase 1: research-based check-in, AI and UX (2026-12-13)

| Area | What changed |
|---|---|
| AI | `backend/services/llm.js`: REST calls, no SDK. Gemini `gemini-3.5-flash` for reports, then `gemini-3.5-flash-lite`, then OpenRouter `openai/gpt-4o-mini` as backup. A malformed or cut-off answer counts as a failure, so the next provider is tried. Chat uses flash-lite (about 1s). |
| Check-in v2 | `backend/questionnaire/v2.js`: 42 core questions plus 12 situation questions (living together, long-distance, kids, family expectations, intercultural, shared money). Typed answers (agree, frequency, 0–10, choice, multi). Inclusive of every relationship stage. |
| Scoring | `services/scoring.js`: 14 weighted areas based on published research (satisfaction, perceived partner commitment, appreciation, responsiveness, conflict, trust, attachment and more). Not a clinically validated instrument, and the app says so. |
| Insights | `services/insights.js`: what each area × band means, 2 tips and a timed exercise per area, plus safety resources (112 / 181 / Tele-MANAS 14416). Works with no AI at all; the AI personalises on top. |
| Couple report | Area comparison, gaps, "how well you read each other" (perception gap), shared strengths, what to talk about, a date idea. Partners only ever see area scores. |
| Coach | Remembers the conversation (`chat_messages`). Knows the user's stage, scores, focus areas and partner. Suggested prompts. Adds safety resources when a message mentions abuse or self-harm. Users can clear history. |
| DB | `backend/migrations/002_checkin_v2.sql` runs automatically at startup (idempotent, advisory-locked). The v2 questions are upserted on every boot. Old v1 reports still render, with a "take the new check-in" prompt. |
| UI | New check-in (one tap per question, auto-advance, section progress, resume, keyboard shortcuts, skippable sensitive items). New report, couple report and chat pages. Register and Profile have relationship stage, length and living chips. Landing no longer has fake testimonials or the "10,000+ couples" claim. |

Before deploying, back up the database; 002 alters CHECK constraints on `users` and `questions`.

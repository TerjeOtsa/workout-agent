# Overload Coach (MVP)

Production-minded local-first MVP for:
- Workout AI coaching with deterministic progressive overload
- Nutrition logging/planning from natural language and pantry inventory
- Safety-first pain modification guidance with health-document context

## Stack
- Frontend: Next.js (App Router, TypeScript) + Tailwind CSS
- Backend: Next.js server components, server actions, route handlers
- DB: PostgreSQL + Prisma ORM
- Auth: Email/password + Google OAuth + server-side session store (hashed opaque tokens in DB) + httpOnly cookie
- AI: Explicit multi-agent orchestration with pluggable LLM provider and mock fallback
- Tests: Vitest

## Implemented Agent Modules
- `IntakeAgent`: raw goal text -> structured constraints/preferences
- `SchedulerAgent`: weekly schedule/day split builder
- `WorkoutCoachAgent`: per-day exercise, sets/reps/RPE plan
- `SessionTuningAgent`: modifies a session from feedback like "more of this / less of that"
- `ProgressiveOverloadAgent`: deterministic next-week load/set recommendations
- `PainSafetyAgent`: conservative symptom handling + red-flag escalation
- `NutritionAgent`: meal parsing, macro estimates, pantry-first meal plan
- `DocumentRagAgent`: health-doc snippet retrieval for coaching/safety context
- `AnalyticsAgent`: adherence/fatigue/bodyweight summary metrics

Agent orchestration is in `lib/agents/orchestrator.ts`.

## Agent Service API
The agent network is now wrapped behind versioned route handlers in the same Next.js app.

Routes:
- `GET /api/health`
- `GET /api/ready`
- `GET /api/auth/google/start`
- `GET /api/auth/google/callback`
- `GET /api/v1/agents/status`
- `POST /api/v1/agents/plan-week`
- `POST /api/v1/agents/session-tune`
- `POST /api/v1/agents/meal-log`
- `POST /api/v1/agents/recipe`
- `POST /api/v1/agents/pain-check`
- `GET /api/v1/agents/overload`
- `GET /api/v1/agents/analytics`

Characteristics:
- Uses the existing session cookie auth model, so the current frontend does not need to change.
- Returns a stable JSON envelope with:
  - `requestId`
  - `execution`
  - `tookMs`
  - `data` or `error`
- Applies trusted-origin checks on write routes.
- Applies in-memory rate limiting per route/user/IP.

Example response shape:
```json
{
  "ok": true,
  "requestId": "9d5d0d9f-6d78-4f68-a9cb-123456789abc",
  "execution": {
    "mode": "hybrid_ai",
    "provider": "NVIDIA",
    "orchestrationEnabled": true,
    "llmRefinementEnabled": true,
    "fallbackLikely": false
  },
  "tookMs": 842,
  "data": {}
}
```

## Data Model (Prisma)
Defined in `prisma/schema.prisma`:
- `User`
- `GoalProfile`
- `CalendarWeek`
- `CalendarDayPlan`
- `WorkoutTemplate`
- `WorkoutSession`
- `Exercise`
- `SessionExercise`
- `SetLog`
- `PainLog`
- `BodyweightLog`
- `NutritionLog`
- `PantryItem`
- `HealthDocument`
- `AgentRunLog`
- `WeekRegenCounter`

## Deterministic Overload Logic
Core logic is in:
- `lib/overload/e1rm.ts`
- `lib/overload/progression.ts`

Includes:
- Epley e1RM from top set
- Weekly volume aggregation (`sets * reps * load`) by muscle group
- Rule-based progression:
  - Progress load when reps achieved at target effort
  - Hold/reduce with misses/high RPE
  - Conservative pain-based reductions/substitutions
  - Deload trigger by schedule/fatigue markers

## Natural Language Goal Intake
Pipeline in:
- `lib/parsers/goalParser.ts` (regex/heuristic first)
- `lib/agents/intakeAgent.ts` (optional LLM refinement)

Extracts:
- frequency range
- split preference
- equipment constraints
- session time
- primary goals
- disliked exercises
- injury/pain mentions

Final structured goal object is stored in `GoalProfile`.

## Nutrition
- Calorie target (Mifflin-St Jeor + activity multiplier + goal adjustment): `lib/nutrition/calories.ts`
- Meal parsing and macro estimation: `lib/nutrition/parser.ts`
- Built-in food macro table + pantry-driven weekly meal planning

## Health Docs + Safety
- Uploads go through a storage driver:
  - local filesystem in development
  - S3-compatible object storage in production
- Text/markdown notes supported directly
- PDF extraction implemented using `pdf-parse`
- Red-flag screening in `lib/safety/redFlags.ts`
- Safety language is non-diagnostic and escalates to clinician guidance when needed

## LLM Configuration
Single env-based config:
- `lib/llm/config.ts`

Environment variables:
- `APP_ORIGIN` (comma-separated allowed origins for auth write routes; defaults to current host when omitted)
- `DATABASE_URL` (Postgres connection string)
- `RUN_PRISMA_MIGRATE` (`true` by default; runs `prisma migrate deploy` on container start)
- `SESSION_SECRET` (required in production)
- `SESSION_TTL_DAYS` (default `14`)
- `SESSION_MAX_ACTIVE` (default `5` concurrent active sessions per user)
- `SESSION_TOUCH_INTERVAL_SECONDS` (default `300`, session last-seen update cadence)
- `PASSWORD_BCRYPT_ROUNDS` (default `12`)
- `AUTH_RATE_LIMIT_WINDOW_MS` (default `900000`)
- `AUTH_RATE_LIMIT_MAX_ATTEMPTS` (default `10`)
- `AUTH_RATE_LIMIT_BLOCK_MS` (default `900000`)
- `AGENT_ORCHESTRATION_ENABLED` (`true` by default; set `false` for deterministic no-agent mode)
- `AGENT_API_RATE_LIMIT_WINDOW_MS` (default `60000`)
- `AGENT_API_RATE_LIMIT_MAX_REQUESTS` (default `120`)
- `AGENT_API_RATE_LIMIT_BLOCK_MS` (default `60000`)
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `LLM_PROVIDER` (`mock`, `openai`, or `nvidia`)
- `ALLOW_EXTERNAL_LLM` (`false` by default; must be `true` before any external LLM requests are allowed)
- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `OPENAI_TIMEOUT_MS` (request timeout in ms, default `25000`)
- `OPENAI_MAX_RETRIES` (default `3`)
- `OPENAI_INITIAL_RETRY_DELAY_MS` (default `400`)
- `OPENAI_MAX_RETRY_DELAY_MS` (default `4000`)
- `OPENAI_CIRCUIT_FAILURE_THRESHOLD` (default `5`)
- `OPENAI_CIRCUIT_COOLDOWN_MS` (default `60000`)
- `OPENAI_LATENCY_THRESHOLD_MS` (default `16000`)
- `OPENAI_SLOW_RESPONSE_THRESHOLD` (default `3`)
- `OPENAI_MAX_DAILY_TOKENS` (optional token budget; opens circuit when exceeded)
- `OPENAI_MAX_REQUESTS_PER_MINUTE` (optional request budget breaker)
- `NVIDIA_API_KEY`
- `NVIDIA_MODEL` (default `qwen/qwen3.5-397b-a17b`)
- `NVIDIA_BASE_URL` (default `https://integrate.api.nvidia.com/v1/chat/completions`)
- `NVIDIA_TIMEOUT_MS` (request timeout in ms, default `25000`)
- `NVIDIA_MAX_RETRIES` (default `3`)
- `NVIDIA_INITIAL_RETRY_DELAY_MS` (default `400`)
- `NVIDIA_MAX_RETRY_DELAY_MS` (default `4000`)
- `NVIDIA_CIRCUIT_FAILURE_THRESHOLD` (default `5`)
- `NVIDIA_CIRCUIT_COOLDOWN_MS` (default `60000`)
- `NVIDIA_LATENCY_THRESHOLD_MS` (default `16000`)
- `NVIDIA_SLOW_RESPONSE_THRESHOLD` (default `3`)
- `NVIDIA_MAX_DAILY_TOKENS` (optional token budget breaker)
- `NVIDIA_MAX_REQUESTS_PER_MINUTE` (optional request budget breaker)
- `NVIDIA_TOP_P` (default `0.8`)
- `NVIDIA_TOP_K` (default `20`)
- `NVIDIA_PRESENCE_PENALTY` (default `0`)
- `NVIDIA_REPETITION_PENALTY` (default `1`)
- `NVIDIA_ENABLE_THINKING` (default `false`)
- `NVIDIA_USE_GUIDED_JSON` (default `true`, uses NVIDIA guided JSON for structured agent outputs)
- `NVIDIA_STREAM` (default `true`, uses SSE streaming mode for NVIDIA chat completions)
- `LLM_ENABLE_REFINEMENT`
- `AGENT_RUN_LOGS` (`false` by default; enable only for debugging)
- `WEEK_REGEN_DAILY_LIMIT` (`20` by default)
- `FILE_STORAGE_DRIVER` (`local` or `s3`)
- `S3_ENDPOINT` (optional; required for R2/MinIO/custom S3-compatible endpoints)
- `S3_REGION` (default `us-east-1`)
- `S3_BUCKET`
- `S3_ACCESS_KEY_ID`
- `S3_SECRET_ACCESS_KEY`
- `S3_FORCE_PATH_STYLE` (`false` by default; often `true` for MinIO/local stacks)
- `S3_PREFIX` (default `uploads`)
- `S3_PUBLIC_BASE_URL` (optional public base URL for stored file links)

Runtime modes:
- With local agents only: `AGENT_ORCHESTRATION_ENABLED=true`, `LLM_PROVIDER=mock` (no external calls).
- With OpenAI agents: `AGENT_ORCHESTRATION_ENABLED=true`, `LLM_PROVIDER=openai`, `ALLOW_EXTERNAL_LLM=true`, and `OPENAI_API_KEY` set.
- With NVIDIA agents: `AGENT_ORCHESTRATION_ENABLED=true`, `LLM_PROVIDER=nvidia`, `ALLOW_EXTERNAL_LLM=true`, and `NVIDIA_API_KEY` set.
- Without agents: `AGENT_ORCHESTRATION_ENABLED=false` (app uses deterministic fallback pipeline and still works end-to-end).

Prompts are versioned in `prompts/v1/*.md`.
Structured agent calls use provider-side schema guidance: OpenAI uses strict JSON schema mode, and NVIDIA uses JSON-object mode plus guided JSON when enabled.

## Pages
- `/auth`
- `/onboarding`
- `/calendar`
- `/workout/[dayPlanId]`
- `/workout/[dayPlanId]/run`
- `/progress`
- `/nutrition`
- `/health-docs`
- `/settings` (User Profile)
- `/admin` (admin-only user access and permissions)

## Seed Data
`prisma/seed.ts` creates:
- common exercise catalog
- demo user
- starter goal/profile
- seeded calendar week/day plans
- starter pantry items
- sample bodyweight log

Demo credentials:
- Email: set `SEED_ADMIN_EMAIL` in `.env` before seeding
- Password: set `SEED_ADMIN_PASSWORD` in `.env` before seeding
- Role: `ADMIN`
- Login: enabled
- Extra permissions: manage users, view agent logs

Auth bootstrap behavior:
- If you skip seeding and register through `/auth`, the first created account is automatically granted `ADMIN` + user-management permissions.
- Registration requires a strong password (12+ chars, upper/lower/number/special).
- Login/register/logout endpoints are origin-checked and rate-limited.
- Google OAuth uses the existing session system and will:
  - link to an existing account when the verified Google email matches
  - create a new account when no match exists
  - grant `ADMIN` to the first-ever account created through Google if no user exists yet

## Google OAuth Setup
Create a Google OAuth client in Google Cloud and set:
- Authorized JavaScript origins:
  - `http://localhost:3000` for local development
  - your production app origin later
- Authorized redirect URIs:
  - `http://localhost:3000/api/auth/google/callback`
  - `https://your-domain.com/api/auth/google/callback` in production

Then add to `.env`:
```bash
GOOGLE_CLIENT_ID="your-google-client-id"
GOOGLE_CLIENT_SECRET="your-google-client-secret"
```

Current flow:
- User clicks `Continue with Google`
- App redirects to `GET /api/auth/google/start`
- App sends the user to Google with state + PKCE
- Google redirects back to `GET /api/auth/google/callback`
- The callback verifies the Google identity, links or creates the user, then creates the same server-side session cookie used by email/password auth

## Setup
1. Install deps:
```bash
npm install
```

2. Create env file:
```bash
cp .env.example .env
```
Start Postgres locally if needed:
```bash
docker compose -f docker-compose.postgres.yml up -d
```

Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` to your own values before running seed.

3. Run Prisma migrate:
```bash
npx prisma migrate dev --name postgres_baseline
```

4. Seed:
```bash
npx prisma db seed
```

5. Run tests:
```bash
npm test
```

6. Start dev server:
```bash
npm run dev
```

7. Open:
`http://localhost:3000`

## npm Scripts
- `npm run dev`
- `npm run dev:webpack`
- `npm run build`
- `npm run start`
- `npm test`
- `npm run prisma:studio`
- `npm run seed`

## Container Deployment
The app is now configured for container deployment:
- `next.config.ts` uses `output: "standalone"`
- `Dockerfile` builds a standalone production image
- `scripts/docker-entrypoint.mjs` runs `prisma migrate deploy` before starting the app
- `.dockerignore` excludes local-only files

Build locally:
```bash
docker build -t overload-coach .
```

Run locally:
```bash
docker run --rm -p 3000:3000 --env-file .env overload-coach
```

Production note:
- The service wrapper is ready for deployment.
- Production now assumes:
  - managed Postgres
  - object storage for uploaded documents when `FILE_STORAGE_DRIVER=s3`
- Local development can still keep file uploads on disk by leaving `FILE_STORAGE_DRIVER=local`.

## Production Readiness Plan
A prioritized launch checklist is in `docs/production-readiness.md`.

High-priority publish blockers (P0):
- Add rate limits on auth and write-heavy routes.
- Add structured server logging, error tracking, and uptime monitoring.
- Add backup/restore procedures for Postgres and object storage.
- Harden auth/session security for internet exposure (cookie flags, CSRF strategy, password reset flow).

## Product Tour (Happy Path)
1. Log in with demo user.
2. Go to `/onboarding`, paste natural-language goals, submit.
   - Optional: open "quick constraints" and confirm frequency/split/time/equipment to tighten deterministic planning.
3. Open `/calendar`, click a training day.
4. Review weekly summary chips (training days, recovery days, average session duration, focus) and regenerate if needed.
5. Regenerating a week warns before recreating an existing plan, supports "Do not show again today", and enforces a daily regeneration cap.
6. In `/workout/[dayPlanId]`, tune the exercise list with natural language feedback, then click `Start Session`.
7. In `/workout/[dayPlanId]/run`, complete one exercise at a time with current records, targets, and set logging.
8. View `/progress` for e1RM trend, volume, and next-week overload targets.
9. Use `/nutrition` to log meals in plain English, manage pantry quickly (bulk add/remove/clear), and click generated meals to view structured recipes (ingredients, method, tips).
10. Upload notes/PDFs in `/health-docs` and search for relevant snippets.
11. Adjust profile/preferences in User Profile (`/settings`).
12. If logged in as admin, open `/admin` to manage email login access and permission flags.

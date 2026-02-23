# Overload Coach (MVP)

Production-minded local-first MVP for:
- Workout AI coaching with deterministic progressive overload
- Nutrition logging/planning from natural language and pantry inventory
- Safety-first pain modification guidance with health-document context

## Stack
- Frontend: Next.js (App Router, TypeScript) + Tailwind CSS
- Backend: Next.js server components, server actions, route handlers
- DB: SQLite + Prisma ORM
- Auth: Email/password + server-side session store (hashed opaque tokens in DB) + httpOnly cookie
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
- Uploads stored locally under `/uploads`
- Text/markdown notes supported directly
- PDF extraction implemented using `pdf-parse`
- Red-flag screening in `lib/safety/redFlags.ts`
- Safety language is non-diagnostic and escalates to clinician guidance when needed

## LLM Configuration
Single env-based config:
- `lib/llm/config.ts`

Environment variables:
- `APP_ORIGIN` (comma-separated allowed origins for auth write routes; defaults to current host when omitted)
- `SESSION_SECRET` (required in production)
- `SESSION_TTL_DAYS` (default `14`)
- `SESSION_MAX_ACTIVE` (default `5` concurrent active sessions per user)
- `SESSION_TOUCH_INTERVAL_SECONDS` (default `300`, session last-seen update cadence)
- `PASSWORD_BCRYPT_ROUNDS` (default `12`)
- `AUTH_RATE_LIMIT_WINDOW_MS` (default `900000`)
- `AUTH_RATE_LIMIT_MAX_ATTEMPTS` (default `10`)
- `AUTH_RATE_LIMIT_BLOCK_MS` (default `900000`)
- `AGENT_ORCHESTRATION_ENABLED` (`true` by default; set `false` for deterministic no-agent mode)
- `LLM_PROVIDER` (`mock` or `openai`)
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
- `LLM_ENABLE_REFINEMENT`
- `AGENT_RUN_LOGS` (`false` by default; enable only for debugging)
- `WEEK_REGEN_DAILY_LIMIT` (`20` by default)

Runtime modes:
- With local agents only: `AGENT_ORCHESTRATION_ENABLED=true`, `LLM_PROVIDER=mock` (no external calls).
- With OpenAI agents: `AGENT_ORCHESTRATION_ENABLED=true`, `LLM_PROVIDER=openai`, `ALLOW_EXTERNAL_LLM=true`, and `OPENAI_API_KEY` set.
- Without agents: `AGENT_ORCHESTRATION_ENABLED=false` (app uses deterministic fallback pipeline and still works end-to-end).

Prompts are versioned in `prompts/v1/*.md`.
Structured agent calls use provider-side JSON schema mode with strict validation when OpenAI is enabled.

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

## Setup
1. Install deps:
```bash
npm install
```

2. Create env file:
```bash
cp .env.example .env
```
On Windows paths with spaces, use an absolute SQLite path in `.env` if needed (for example `file:C:/Users/<you>/overload-coach.db`).
Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` to your own values before running seed.

3. Run Prisma migrate:
```bash
npx prisma migrate dev --name init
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

## Production Readiness Plan
A prioritized launch checklist is in `docs/production-readiness.md`.

High-priority publish blockers (P0):
- Move from SQLite file storage to a managed production database (Postgres recommended).
- Add rate limits on auth and write-heavy routes.
- Add structured server logging, error tracking, and uptime monitoring.
- Add backup/restore procedures for DB and uploads.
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

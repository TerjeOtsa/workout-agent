# Agent Service Deployment

## Goal
Expose the existing agent network through your own web service without changing the current frontend flow.

## Current shape
- Frontend and backend remain in one Next.js app.
- Agent orchestration stays in `lib/agents/orchestrator.ts`.
- A service boundary now exists under `app/api/v1/agents/*`.

## Why this shape
- Lowest-risk path from local MVP to deployable beta.
- No frontend rewrite.
- No separate microservice to operate yet.
- The service boundary is still explicit and versioned.

## Implemented endpoints
- `GET /api/health`
- `GET /api/ready`
- `GET /api/v1/agents/status`
- `POST /api/v1/agents/plan-week`
- `POST /api/v1/agents/session-tune`
- `POST /api/v1/agents/meal-log`
- `POST /api/v1/agents/recipe`
- `POST /api/v1/agents/pain-check`
- `GET /api/v1/agents/overload`
- `GET /api/v1/agents/analytics`

## Service behavior
- Uses the same session-cookie auth as the web app.
- Returns stable JSON envelopes with request IDs and execution mode metadata.
- Applies trusted-origin checks on write routes.
- Applies in-memory rate limiting.

## Deploy target recommendation
Phase 1:
- Deploy the current Next.js app as one service.
- Keep the new agent API internal to the same app domain.

Phase 2:
- Optionally split the agent API into its own service once traffic justifies it.

## Required public-beta infra changes
Do these before public deployment:

1. Database
- The codebase now targets Postgres.
- Run `prisma migrate deploy` in the target environment.

2. File storage
- Set `FILE_STORAGE_DRIVER=s3` and point it at R2, S3, or another S3-compatible store.
- Keep only metadata and extracted text in the database.

3. Secrets
- Set:
  - `SESSION_SECRET`
  - `APP_ORIGIN`
  - `DATABASE_URL`
  - provider API key env vars if using external LLMs

4. Runtime
- Use the included `Dockerfile`.
- Keep `next.config.ts` standalone output enabled.
- The container entrypoint runs `prisma migrate deploy` automatically unless `RUN_PRISMA_MIGRATE=false`.

## Suggested hosting
- Railway: easiest for one app + Postgres
- Fly.io: good if you want more explicit container control

## Remaining production work
- Provision the actual Postgres instance.
- Provision the actual S3/R2 bucket and credentials.
- Add structured logging and error monitoring.

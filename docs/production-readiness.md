# Overload Coach Production Readiness

This checklist is ordered by impact and risk reduction for a real public launch.

## P0: Must Complete Before Public Release

1. **Provision production data services**
- Use managed Postgres (Neon, Supabase, RDS, Railway, etc.).
- Use object storage for uploaded health documents (R2, S3, MinIO, etc.).
- Add migration and rollback runbooks for deploys.

2. **Harden authentication**
- Enforce secure cookies in production (`Secure`, `HttpOnly`, `SameSite=Lax/Strict`).
- Add brute-force protection and route-level rate limits for login/register.
- Add password reset flow and email verification.

3. **Protect write-heavy endpoints**
- Rate limit: week regeneration, onboarding submit, session tuning, meal logging, document upload.
- Add server-side request size limits for uploads and text payloads.

4. **Observability and error handling**
- Add structured logs with request IDs.
- Add error tracking (Sentry, Logtail, etc.).
- Add health endpoint and uptime monitoring.

5. **Data safety**
- Daily DB backup + restore test.
- Object storage backup/retention policy.
- Retention policy for logs and files.

6. **Privacy and safety guardrails**
- Add clear consent and privacy text for health data.
- Add export/delete account data flows.
- Keep medical language conservative and non-diagnostic in all user-visible outputs.

## P1: Strongly Recommended for Launch Quality

1. **Agent reliability**
- Add timeout budgets and fallback behavior per agent task.
- Keep deterministic fallback as hard safety net for all critical flows.
- Track response quality metrics: parse success rate, plan acceptance rate, retry count.

2. **Schema and validation consistency**
- Validate all server actions with a schema layer (Zod or similar).
- Return consistent typed API errors for better UI feedback.

3. **Background work and responsiveness**
- Move expensive generation steps to jobs/queues where possible.
- Add optimistic UI or progress feedback for long-running actions.

4. **Testing depth**
- Add integration tests for:
  - onboarding -> calendar generation
  - session tuning -> run flow
  - nutrition logging and pantry planning
- Add regression tests for pain red-flag escalation language.

5. **Accessibility**
- Run automated checks (axe/lighthouse).
- Verify keyboard flow and focus states across all forms/modals.
- Keep AA contrast for text and controls.

## P2: Growth and Scale

1. **Performance**
- Cache read-heavy dashboard queries.
- Add indexes after observing real query plans.
- Add edge caching for static assets and non-sensitive pages.

2. **Product analytics**
- Measure activation funnel:
  - onboarding complete
  - first week generated
  - first workout completed
  - week-2 retention

3. **Platform hardening**
- Add CI pipeline gates: typecheck, lint, tests, build.
- Add staging environment and release checklist.

## UX Improvements To Prioritize Next

1. **Single-flow onboarding**
- Keep one clear CTA path: set goals -> review week -> start first workout.

2. **Calendar clarity**
- Keep day cards focused on action: open session, start, complete.
- Show completion status and missed sessions clearly.

3. **Workout runner quality**
- Make set logging frictionless (save-and-next shortcuts, defaults from prior set).
- Keep pain check-in optional but accessible during each exercise.

4. **Nutrition simplification**
- Keep two clear tabs (calorie logging vs meal prep).
- Show simple daily targets and progress bars first, detail second.

## Agent and Prompt Quality Checklist

1. **Prompt contracts**
- Every prompt should include:
  - strict role and boundaries
  - required output schema
  - forbidden outputs (diagnosis, unsafe progression)
  - examples and counterexamples

2. **Post-response validation**
- Reject invalid/unsafe outputs and auto-fallback to deterministic planner.
- Log validation failures for prompt iteration.

3. **Cost/latency controls**
- Keep daily token/request budgets.
- Route low-value tasks to deterministic logic by default.

## Release Gate (Go/No-Go)

Ship only when all of these are true:
- No P0 item is open.
- End-to-end happy path passes on fresh database.
- Error monitoring and backups are verified.
- Safety messaging is reviewed for non-diagnostic compliance.

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

TOEIC practice platform with AI agent & learning analytics (graduation thesis). Polyglot microservices monorepo under `apps/` — **each service has its own `package.json` / `requirements.txt`; there is no root workspace**, so always `cd apps/<svc>` before running npm/pip commands. Code comments, docs (`docs/`), and user-facing error messages are mostly in Vietnamese; keep that style when editing.

| Service | Stack | Port | DB schema |
|---|---|---|---|
| `api-gateway` | NestJS | 3000 | — |
| `user-svc` | NestJS + TypeORM | 3001 | `user_svc` |
| `content-svc` | NestJS + TypeORM + MinIO | 3002 | `content_svc` |
| `practice-svc` | NestJS + TypeORM | 3003 | `practice_svc` |
| `analytics-svc` | FastAPI + SQLAlchemy | 8000 | `analytics_svc` |
| `ai-svc` (+ `ai-consumer`) | FastAPI + SQLAlchemy + pgvector + OpenAI | 8000 | `ai_svc` |
| `web-client` (learners), `web-admin` (admins) | Next.js 16, React 19, Tailwind v4, shadcn | 3000 | — |

**Next.js apps:** `apps/web-client/AGENTS.md` and `apps/web-admin/AGENTS.md` warn that Next 16 has breaking changes vs. training data — read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code.

## Commands

Full stack (the normal way to run everything; source dirs are bind-mounted, so services hot-reload):
```bash
cp env.example .env          # file is env.example (no leading dot), fill LLM_API_KEY, JWT_PRIVATE_KEY/JWT_PUBLIC_KEY
docker compose up -d --build
docker compose logs -f practice-svc
```
UIs: app at http://localhost (Traefik public entrypoint), Traefik dashboard :8080, RabbitMQ :15672, MinIO console :9001.

NestJS services (`api-gateway`, `user-svc`, `content-svc`, `practice-svc`):
```bash
npm run start:dev            # watch mode
npm run lint                 # eslint --fix
npm test                     # jest (unit specs: src/**/*.spec.ts)
npx jest src/path/to/file.spec.ts   # single test file
npm run test:e2e             # test/jest-e2e.json
```
Test coverage is currently only the scaffolded `app.controller.spec.ts` per service.

Next.js apps: `npm run dev`, `npm run build`, `npm run lint`.

Python services have no test/lint setup; run with `uvicorn app.main:app --reload --port 8000` (inside the service dir). `ai-consumer` runs `python -m app.consumers.job_consumer`.

### Migrations (TypeORM: user-svc, content-svc, practice-svc)
- `synchronize: false` everywhere — every entity change needs a migration in `src/database/migrations/`.
- The CLI uses `data-source.ts` at the service root, which loads **`.env.local`** in that service dir (needs a `DATABASE_URL` pointing at `localhost:5432`). Its `schema:` must match the service, otherwise the `migrations` table lands in the wrong schema. Prefer the service's own DB user in that URL (e.g. `practice_svc:practice_svc_pass`); if you run migrations as the admin user, rerun `service-roles.sh` afterwards so the new tables belong to the service user.
- `npm run migration:run` (or inside the container, which already uses the service's DB user: `docker compose exec practice-svc npm run migration:run`)
- `npm run migration:generate` always writes `<timestamp>-init.ts` (path is hardcoded in the script). For a descriptive name, call the CLI directly: `npx typeorm-ts-node-commonjs migration:generate -d data-source.ts src/database/migrations/AddFooColumn`.
- The Python services have no migrations: they call `Base.metadata.create_all` on startup (creates missing tables only), then add the columns listed in `ADDED_COLUMNS` (`app/core/database.py`). Dropping tables/columns is manual SQL in `scripts/dev/drop_unused_tables.sql`.
- Entities declare every FK / index / CHECK name used by hand-written migrations, so `migration:generate --dr` must report "No changes" in all 3 TypeORM services; keep it that way when adding constraints.
- Dev reset: drop and recreate the service schema, then run `service-roles.sh` (see README). `infra/postgres/init.sql` creates all schemas + the `vector` extension and `service-roles.sql` creates the per-service DB users, but only on the first init of an empty volume.
- **After restoring a dump** (it carries the old owners): `docker compose exec postgres bash /opt/lexgo/service-roles.sh`, otherwise services get `permission denied`.

### Seeding
- `user-svc`: `npm run seed:users`
- `content-svc`: `npm run seed:taxonomy`, `npm run seed:content -- [--reset] [<json> [<mediaDir>] …]` (defaults to every `data/final_<id>.json` + `data/media/<id>/`; each file becomes one published Full test in the exam pool; additive: already-imported files are skipped, incomplete sources are skipped with the reason; it does **not** build practice/Mini tests from these items, so measurement items never leak into practice; labels, explanations and translations missing from the source come from `src/database/seeds/mock-labels.json`). `--reset` wipes bank + tests but keeps taxonomy/vocabulary/KB; run `scripts/dev/reset-learner-data.sql` first (see README.md), since learner data references question ids. `npm run seed:partial` imports an incomplete source (`data/final_test_1.json`: Parts 1–5 only) split into the draft measurement Mini "Lexgo Mini 2" (exam pool, Part 6/7 left for admin AI fill) and practice sets. New sources: `ai-svc` `scripts/fill_transcripts.py` (listening transcripts from audio), `scripts/fill_bank_labels.py`, `scripts/fill_translations.py`, then `npm run seed:export-labels`. `npm run seed:clean` wipes the whole MinIO bucket and taxonomy. `data/` is gitignored.
- Question formats of Part 1/2 (after `seed:taxonomy`): Part 2 is labeled from the question wording on save; label existing items with `npm run label:p2-formats [-- --apply]` (content-svc). Part 1 (by photo) is labeled by AI: `docker compose exec ai-svc python scripts/fill_bank_labels.py --formats P1 [--image] [--dry-run]`.
- Sharing content between machines: AI / admin-built content lives only in the DB that created it. `npm run bank:export` (content-svc) writes it to `data/bank/` (UUIDs kept, mock items referenced by `source_ref`, MinIO media copied; `--all-media` also copies media of the mock tests, for handing over a `pg_dump`), `npm run bank:import` merges it (insert-if-missing, recodes clashing display codes). Never restore one developer's dump over another's without exporting first.
- RAG knowledge base: `npm run seed:knowledge` (content-svc, upserts by slug through the internal API; ai-svc embeds the entries).
- Score conversion (raw → scaled): one formula system-wide, `raw × 4.95` rounded to 5 (practice-svc `modules/scoring/score-formula.ts` for grading, analytics-svc `services/score_conversion.py` for prediction and E1; a parity test keeps them equal). `npm run seed:score-conversion` (practice-svc) writes `score_conversion_tables` from that same formula; the table only exists to hold an exam-specific table later, and loading one that differs means updating analytics' `raw_to_scaled` too.
- Vocabulary pronunciation by accent: `vocabulary.pronunciation_variants` holds `{us, uk}` IPA next to `audio_variants`; `pronunciation` stays the primary one (US). Fill existing words with `docker compose exec ai-svc python scripts/fill_vocab_pronunciations.py [--dry-run] [--overwrite]` (only fills empty accents unless `--overwrite`; resumes after the daily LLM quota).
- `practice-svc`: `npm run backfill:answer-facts [-- --all]` fills the question facts stored on `attempt_answers` (Part, skill, topics, pool) from content-svc; `npm run rescore:attempts [-- --apply]` recomputes `attempt_scores` (Mini / partial attempts are scaled on a 100-question basis per skill). Both need content-svc running.
- `analytics-svc`: `python -m app.consumers.replay_failed [--apply]` lists / replays `attempt.submitted` messages that failed (kept in `attempt.submitted.failed`).
- `analytics-svc`: `python -m app.scripts.backfill_format_ids [--refresh] [--apply [--recompute]]` fills `answer_events.format_ids` (question formats from content-svc) for answers recorded before events carried `formatIds` (`--refresh`: re-read all Part 1–4 answers after relabeling the bank), then optionally recomputes mastery so the `listening_format` dimensions (Listening by question format, Part 1–4; Part 3+4 share one format set) exist.
- Dictation (Luyện Listening → Nghe chép): `docker compose exec ai-consumer python scripts/build_dictation.py` splits Part 1–4 audio of published tests into sentences (silence detection, needs ffmpeg → run in `ai-consumer`), translates missing sentences with the LLM, and writes `content_svc.dictation_tracks`. Re-runnable; `--dry-run` prints the alignment.

## Architecture

### Request routing (Traefik + gateway)
- Traefik has two entrypoints. **Public** (host port 80): `/api/*` → api-gateway (the `/api` prefix is stripped), `/admin` → web-admin, everything else → web-client. **Internal** (host port 8000, `http://traefik` in-network): `/<svc-name>/*` → that service (prefix stripped). The gateway calls services through Traefik so scaled replicas get load-balanced. Service ports are deliberately not published on the host.
- The gateway is a thin proxy: `modules/proxy/*.proxy.controller.ts` forward `/<svc-name>/*` to `<SVC>_URL`. So the frontend calls `/api/content-svc/tests`, which reaches content-svc as `/tests`. The gateway's `modules/auth` wraps user-svc login/register/refresh and sets the httpOnly `access_token` / refresh cookies. `modules/bff` is a stub that is not registered in `AppModule`.

### Auth
- user-svc signs **RS256** JWTs with `JWT_PRIVATE_KEY`. Every other service verifies them with `JWT_PUBLIC_KEY`. Payload: `{ sub, username, roles, permissions }`.
- Access tokens expire after `JWT_EXPIRES_IN` (15m, same as the cookie); the clients refresh on 401. Admin and learner apps share the same cookie (same host), so one browser holds one session.
- The gateway's global `JwtAuthGuard` reads the `access_token` **cookie** and rewrites it into an `Authorization: Bearer` header for downstream services. The user-svc proxy refuses `/user-svc/auth/*` (internal; the gateway's own `modules/auth` wraps them). Routes opt out with `@Public()`. The whole `content-svc` proxy is `@Public()`, so content-svc enforces its own auth (`JwtAuthGuard`, `OptionalJwtAuthGuard`, `PermissionsGuard` + `@Permissions`).
- RBAC checks **permissions, never role names**: `permissions` / `role_permissions` (catalog + default matrix seeded by user-svc migration `SeedPermissions`) are copied into the JWT `permissions` claim. NestJS uses `@Permissions('a', 'b')` + `PermissionsGuard` (any one of them), FastAPI `require_permission` / `has_permission` (`app/core/auth.py`); web-admin hides menus/buttons via `lib/permissions.ts`. Admins edit the matrix in web-admin (Hệ thống → Phân quyền); the `admin` row is fixed and `role.manage` is admin-only. A new permission needs a migration that also grants it to `admin`. JWT guards return 401 for tokens without the claim so clients refresh. Details: `docs/auth/AUTH_DESIGN.md` §10.1.
- Service-to-service calls (ai-svc → content-svc) bypass the gateway and authenticate with the `x-internal-secret` header (`INTERNAL_SECRET`).
- Rate limiting (NFR-9) lives in user-svc (`modules/auth/rate-limit.service.ts`, counters in Redis): the gateway forwards the client IP as `x-client-ip` (`trust proxy` = 1 behind Traefik). Login is limited per IP and per account (5 wrong passwords → 15-minute lock); exceeding a limit returns `429`. Scripts that log in many times in a row (e.g. rerunning `seed_personas.py`) can hit it: set `AUTH_RATE_LIMIT_ENABLED=false` or flush the `rl:*` keys in Redis.
- Audit log (FR-25): the gateway's global `AuditInterceptor` records every POST/PUT/PATCH/DELETE by an `admin`/`content_manager` account (plus admin-portal logins) and sends it to user-svc `audit-logs` (table `user_svc.audit_logs`); admins read it in web-admin under Hệ thống → Nhật ký quản trị. Read-only POSTs are skipped via the `SKIP` list in `audit.interceptor.ts`, so add new ones there.
- Details: `docs/auth/AUTH_DESIGN.md`.

### Data
One Postgres (pgvector image), one schema per service, and **one DB user per service** (`user_svc`, `content_svc`, `practice_svc`, `analytics_svc`, `ai_svc`, passwords `*_SVC_DB_PASSWORD`) that owns its schema and has no rights on the others (`infra/postgres/service-roles.sql`): a query into another service's schema fails with `permission denied`. The admin user (`POSTGRES_USER`) stays superuser for backups and admin scripts. Cross-service data moves over HTTP or events:
- Question data (answer key by revision, Part, skill, topics, pool, practice-pool counts, vocabulary summary) comes from content-svc's internal API (`docs/api-contracts/content-internal.md`). practice-svc fetches grading data **before** saving an attempt (content-svc down → 503, nothing saved) and stores the question facts on `attempt_answers`, so reports and dashboards read only `practice_svc`. The `attempt.submitted` event carries `pool` per answer.
- `?schema=` in `DATABASE_URL` is **ignored by both TypeORM and SQLAlchemy**: NestJS services set `schema` in `DataSourceOptions`, and the Python services strip it and apply `schema_translate_map` (`app/core/database.py`).

### Async events (RabbitMQ; queue name = event name)
- `practice-svc` emits `attempt.submitted` after grading → `analytics-svc` `consumers/attempt_consumer.py` updates the learner analytics tables. A message that fails is copied to `attempt.submitted.failed` with the error (replay script above).
- `user-svc` (exam-goals) emits `exam_goal.created` on `ai_tasks_queue` → `ai-svc` `consumers/goal_consumer.py` (runs inside the API process via lifespan) builds the roadmap.
- `ai-svc` `/generate/*` creates an `AiGenerationJob` row (`status=queued`) and publishes its id to `ai.generation_jobs` → the separate `ai-consumer` container (`consumers/job_consumer.py`) generates questions, vocabulary, and TTS audio (edge-tts + ffmpeg), then writes results back to content-svc over its internal endpoints. See `docs/AI_GENERATION_FLOW.md`.
- NestJS producers use `@nestjs/microservices` `ClientProxy.emit`; Python consumers use `aio-pika`.

### LLM (ai-svc)
All LLM calls go through `app/core/llm_client.py`: Gemini models in rotation, then the backup OpenAI-compatible provider (`COACH_FALLBACK_*`, key `E2_API_KEY`) when Gemini is out of quota / overloaded (`LLM_FALLBACK`, `LLM_BUDGET`); `LLM_PRIMARY=fallback` puts the backup first (e.g. on demo day). Image requests (Part 1 generation) stay on Gemini. AI Coach runs (`POST /coach/runs` + polling) live in Redis, so any ai-svc replica can answer the polling.

### NestJS module layout
Services follow `src/modules/<domain>/{controller,service,module,dto/,entities/}` plus `src/common/{guards,decorators}` and `src/config/`. When deciding which module owns a new table, follow `docs/quy-uoc-chia-module-nestjs.md` (aggregate cohesion → authoring lifecycle → hot-path joins → table-prefix rule), which includes the per-service table → module mapping.

### Reference docs
`docs/` holds the SRS (`SRS_ADD_toeic_platform_v2.md`), the DB schema design (`thiet_ke_db_schema_toeic_v4.md`), the learning-path design, auth design/testing guides, and the admin UI design.

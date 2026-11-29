# Stride platform: backend, web dashboards and monorepo plan (v2)

Status: **Phase 0 (foundation) is implemented; everything else is still design.** See "Phase 0 as built" at the end of section 14 for exactly what exists, what was verified and what was deferred. Later phases start only when you say so.

Two honest notes up front:

- **"No security flaws" cannot be promised by anyone.** What this plan commits to is a written threat model, secure defaults, tests that try to break every rule, automated scanning in CI, and a security review before any real user signs up (sections 9 and 14).
- **Legal items are your job, not code.** You have no privacy policy or terms yet. India's DPDP Act and both app stores require them before launch (section 10). I can draft starting templates for a lawyer to review; I am not a lawyer.

---

## 0. Decisions log (your answers)

| #   | Question                 | Your answer                                                     | What it means for the design                                                                                                                                                                                                                                                           |
| --- | ------------------------ | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Login                    | Google **and** Apple                                            | Both verified server-side. Plus password accounts (see 8).                                                                                                                                                                                                                             |
| 2   | Data location            | **India only**, small audience                                  | Database, storage, logs, email and backups all in Indian regions (AWS Mumbai `ap-south-1` recommended). Every third-party service is checked for where it stores data (section 5). Small audience means a simple, cheap, single-region deployment, but with production-grade security. |
| 3   | Social                   | Users see each other's activities and run **challenges**        | Follows, visibility levels, kudos, comments, blocking, reporting, privacy zones and a challenge engine are in v1 (sections 6 and 7). Privacy moves from "later" to "first".                                                                                                            |
| 4   | Existing local data      | Upload on first sign-in                                         | One-time import flow with de-duplication (section 11).                                                                                                                                                                                                                                 |
| 5   | Admin                    | **Admin dashboard** and a **personal dashboard** for each user  | Two web apps and the stats rollups they need (sections 2, 6.5, 8.4, 11).                                                                                                                                                                                                               |
| 6   | Privacy policy and terms | Not written yet                                                 | Blocking item for launch; templates and a data map are part of the work (section 10).                                                                                                                                                                                                  |
| 7   | Helmet result on server  | No                                                              | Stays fully on the phone.                                                                                                                                                                                                                                                              |
| 8   | Framework                | Express with TypeScript                                         | Express 5 + TypeScript in strict mode, built in a layered, testable architecture (section 3).                                                                                                                                                                                          |
| 9   | Passwords                | **Argon2id, not bcrypt**                                        | Email and password accounts exist (needed for the admin dashboard and as a third sign-in option), hashed with Argon2id plus a secret pepper (section 8.2).                                                                                                                             |
| 11  | ORM                      | **Prisma** (instead of Drizzle)                                 | Prisma 7 with the `pg` driver adapter; schema in `prisma/schema.prisma`; RLS and other database-only features as hand-written SQL in migrations; per-request `set_config('app.user_id', …)` inside an interactive transaction so RLS applies; no `*Unsafe` raw queries                 |
| 10  | Code quality             | "Best industry standards, FAANG-style, proper folder structure" | Strict TypeScript, enforced architecture boundaries, ADRs, code owners, conventional commits, CI quality gates, a testing pyramid (sections 3, 12 and 14).                                                                                                                             |

---

## 1. Goals and non-goals

**Goals**

1. Accounts with Google, Apple, or email and password; revocable sessions on every device.
2. Back up and sync every activity across devices, **offline-first** (the phone records with no signal and uploads later).
3. Server-side feed, filter, search and paging.
4. Social: follow people, see their activities, kudos, comments, block and report.
5. Challenges: friends compete over distance, time, elevation or count in a time window, with fair, server-verified standings.
6. A **personal web dashboard** with all of a user's collective data, and an **admin web dashboard** for operating and moderating the service.
7. Secure by default; India-only data; robust under bad input, bad networks and bad actors.

**Non-goals for v1** (the design does not block them): payments, push notifications (in-app notifications only at first), public discovery or search of strangers, a public API for third parties, server-side helmet verification.

---

## 2. Monorepo layout

You asked for one repository you never have to leave, with a proper structure. The standard shape is `apps/` (things that run) and `packages/` (things shared). **Recommendation: move the mobile app into `apps/mobile` as the first, purely mechanical step**, with typecheck, lint and all 250+ tests proving nothing changed. Leaving it at the root would mix an app's config with workspace config forever.

```
stride/
├─ apps/
│  ├─ mobile/                 Expo app (today's src/, app.json, assets/, tests/ moved here)
│  ├─ api/                    Express API (the backend)
│  ├─ dashboard/              personal web dashboard (React + Vite + TypeScript)
│  └─ admin/                  admin web dashboard (React + Vite + TypeScript), separate app on purpose
├─ packages/
│  ├─ contracts/              Zod schemas + TS types for every request and response (OpenAPI generated from these)
│  ├─ domain/                 pure TypeScript business logic shared by app and server
│  │                          (distance, splits, auto-pause, achievements, units, challenge scoring)
│  ├─ api-client/             typed fetch client used by mobile, dashboard and admin
│  ├─ config-typescript/      shared tsconfig bases (strict)
│  ├─ config-eslint/          shared ESLint flat config (incl. architecture rules)
│  └─ test-utils/             fixtures (the GPS track generators), builders, test helpers
├─ infra/                     infrastructure as code (Terraform), Dockerfiles, compose, runbooks
├─ docs/
│  ├─ adr/                    architecture decision records (one short file per decision)
│  ├─ security/               threat model, data map, pen-test checklist
│  └─ runbooks/               deploy, rollback, key rotation, restore, incident
├─ .github/                   workflows, CODEOWNERS, PR template, dependabot
├─ package.json               npm workspaces + Turborepo
├─ turbo.json                 task graph and caching
└─ commitlint.config.js .husky/ .editorconfig .nvmrc
```

Why these packages:

- **`domain`** exists because the server must **recompute** distance, splits, records and challenge progress from the raw track to refuse forged data, and the app already has that logic tested. Moving it into one package means both run the exact same code. (Today these modules live in `apps/mobile/src/features/*`. **Extraction is deferred from Phase 0 to Phase 2**, when the server first needs them: doing it earlier would refactor working, tested code with no consumer.)
- **`contracts`** gives one definition of every API shape, validated on the server and imported by every client, so they cannot drift apart. The OpenAPI document is generated from it.

Tooling: **npm workspaces + Turborepo** (the project already uses npm and its lockfile; Turborepo adds cached, ordered `build`, `lint`, `typecheck`, `test` across packages). Node 22 LTS pinned in `.nvmrc`. Root scripts: `dev:api`, `dev:mobile`, `dev:dashboard`, `dev:admin`, `test`, `lint`, `typecheck`, `db:migrate`, `db:seed`.

---

## 3. Backend architecture (`apps/api`)

A layered, hexagonal ("ports and adapters") structure. Dependencies point inward only, and a lint rule **fails the build** if a layer reaches the wrong way (`eslint-plugin-boundaries` plus `dependency-cruiser`).

```
apps/api/
├─ src/
│  ├─ main.ts                      process entry: load config, build container, listen, graceful shutdown
│  ├─ app.ts                       createApp(deps): builds Express app (no side effects, easy to test)
│  ├─ container.ts                 composition root: the ONLY place concrete classes are wired together
│  ├─ config/                      env schema (Zod), typed `Config`, fail-fast validation
│  ├─ platform/                    cross-cutting infrastructure used by every module
│  │  ├─ http/                      middleware: requestId, security headers, cors, bodyLimit, rateLimit,
│  │  │                             authenticate, authorize, validate, idempotency, errorHandler, notFound
│  │  ├─ db/                        pool, transaction runner (unit of work), RLS context, migrator
│  │  ├─ logging/                   pino logger + redaction rules
│  │  ├─ observability/             OpenTelemetry tracing, Prometheus metrics
│  │  ├─ errors/                    AppError hierarchy (Validation, Unauthorized, Forbidden, NotFound, Conflict, RateLimited…)
│  │  ├─ security/                  token service, password hasher (Argon2id), crypto helpers, CSRF check
│  │  └─ jobs/                      job runner (pg-boss) and scheduler
│  ├─ modules/                     feature modules (vertical slices)
│  │  ├─ auth/                      sign-in (Google, Apple, password), sessions, MFA, password reset, email verify
│  │  ├─ users/                     profile, settings, goals, privacy zones, deletion, export
│  │  ├─ activities/                upsert, track upload, validation + recomputation, feed query, comments, kudos
│  │  ├─ social/                    follows, blocks, reports, social feed, notifications
│  │  ├─ challenges/                create, invite, join, scoring, leaderboards, results
│  │  ├─ stats/                     personal dashboard aggregates and rollups
│  │  ├─ sync/                      change log, push and pull
│  │  ├─ media/                     presigned upload, verification, signed reads
│  │  └─ admin/                     admin-only use cases (users, moderation, metrics, audit, flags)
│  └─ adapters/                    implementations of external ports
│     ├─ google/ apple/             ID token verifiers
│     ├─ storage/                   S3-compatible object storage
│     ├─ email/                     AWS SES (Mumbai)
│     ├─ clock/ id/                 system clock, UUIDv7 generator (replaced by fakes in tests)
│     └─ geocoding/                 later
├─ prisma/
│  ├─ schema.prisma                Prisma models (the source of truth for tables)
│  ├─ migrations/                  forward-only SQL migrations (including hand-written RLS policies, triggers, trigram indexes)
│  └─ seed.ts                      development seed data
├─ prisma.config.ts                Prisma 7 CLI config (migration role URL)
├─ test/
│  ├─ unit/ integration/ security/ contract/ load/
│  └─ helpers/                     Postgres test container, app factory, auth helpers
├─ Dockerfile  openapi/  package.json
```

Each module has the same internal shape, so anyone can find anything:

```
modules/activities/
├─ activities.routes.ts        URL → controller, declares auth + rate limit + schema per route
├─ activities.controller.ts    HTTP only: parse (already validated), call service, shape response. No business logic
├─ activities.service.ts       use cases / business rules. No Express, no SQL. Depends on ports
├─ activities.repository.ts    the ONLY file that talks SQL for this module (interface + Prisma implementation)
├─ activities.mapper.ts        database row ↔ domain object ↔ API response (explicit DTOs, never `SELECT *`)
├─ activities.policy.ts        who may do what (authorization rules as pure functions)
├─ activities.errors.ts        module-specific errors
└─ __tests__/                  unit tests for service and policy; integration tests per route
```

Engineering standards (enforced by tooling, not by good intentions):

- **TypeScript `strict`** plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`. No `any` (lint error); `unknown` plus Zod at every boundary.
- **Dependency injection by constructor** with a hand-written composition root (no framework magic); every external thing (clock, ids, storage, email, token verifiers) is an interface so tests use fakes.
- **Errors are typed**, mapped to RFC 9457 problem responses in exactly one place. No `throw new Error('...')` leaking to clients.
- **Transactions** via a unit-of-work wrapper: a request that writes several tables either fully succeeds or fully rolls back.
- **Immutability and pure functions** for domain logic; side effects only in adapters.
- **No `console.log`** (lint error); structured logging with a request id on every line.
- **Small, reviewed changes:** trunk-based development, PR template, `CODEOWNERS` (security-sensitive paths need an extra reviewer), conventional commits checked by `commitlint`, `husky` + `lint-staged` (format, lint, secret scan before commit), semantic PR titles.
- **ADRs** in `docs/adr/` for every significant choice (Argon2id params, token design, RLS, sync protocol, challenge scoring).
- **API versioning and OpenAPI** generated from the Zod schemas; a CI check fails on breaking changes.

---

## 4. Dependencies

**Runtime:** Node.js 22 LTS, TypeScript 5, PostgreSQL 16 (with `pg_trgm`, `citext`, `pgcrypto`; PostGIS optional later).

### 4.1 `apps/api` runtime

| Package                                                                        | Why                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `express` (v5)                                                                 | HTTP framework; async errors reach the error handler natively                                                                                                                                                                                                                    |
| `zod`                                                                          | Validation of bodies, queries, params, env and provider responses; `.strict()` objects                                                                                                                                                                                           |
| `@asteasolutions/zod-to-openapi`                                               | Generate OpenAPI from the same schemas                                                                                                                                                                                                                                           |
| `prisma` (CLI), `@prisma/client`, `@prisma/adapter-pg`, `pg`                   | **Prisma ORM** (v7) with the PostgreSQL driver adapter: type-safe client, parameterised queries, schema and migration tooling. Row-level security, triggers and trigram indexes are written as raw SQL inside Prisma migrations, because the schema language cannot express them |
| `argon2`                                                                       | **Argon2id** password and recovery-code hashing (native bindings, maintained)                                                                                                                                                                                                    |
| `jose`                                                                         | JWT signing and verification (ES256/EdDSA, key rotation)                                                                                                                                                                                                                         |
| `google-auth-library`                                                          | Verify Google ID tokens                                                                                                                                                                                                                                                          |
| `apple-signin-auth`                                                            | Verify Sign in with Apple identity tokens                                                                                                                                                                                                                                        |
| `otplib`                                                                       | TOTP two-factor codes (mandatory for admins, optional for users)                                                                                                                                                                                                                 |
| `@zxcvbn-ts/core` (+ language packs)                                           | Password strength estimation locally (no network)                                                                                                                                                                                                                                |
| `helmet`                                                                       | Security headers                                                                                                                                                                                                                                                                 |
| `cors`                                                                         | Strict allow-list for the two web origins only                                                                                                                                                                                                                                   |
| `express-rate-limit` + `rate-limit-redis`, `ioredis`                           | Rate limiting (Redis once there is more than one instance)                                                                                                                                                                                                                       |
| `pino`, `pino-http`                                                            | Structured logs with redaction                                                                                                                                                                                                                                                   |
| `@opentelemetry/*`, `prom-client`                                              | Tracing and metrics                                                                                                                                                                                                                                                              |
| `@sentry/node`                                                                 | Error tracking (scrubbed; see data residency note in 5)                                                                                                                                                                                                                          |
| `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `@aws-sdk/client-sesv2` | Storage and email, Mumbai region                                                                                                                                                                                                                                                 |
| `sharp`, `file-type`                                                           | Re-encode and verify uploaded images                                                                                                                                                                                                                                             |
| `uuid` (v7)                                                                    | Time-ordered ids                                                                                                                                                                                                                                                                 |
| `pg-boss`                                                                      | Background jobs on Postgres                                                                                                                                                                                                                                                      |
| `cookie` (parse only)                                                          | The web refresh cookie                                                                                                                                                                                                                                                           |

### 4.2 Dev, test and quality

`vitest`, `supertest`, `@testcontainers/postgresql`, `prisma` (CLI: migrate, generate), `eslint` + `typescript-eslint` + `eslint-plugin-security` + `eslint-plugin-boundaries`, `dependency-cruiser`, `prettier`, `tsx`, `turbo`, `husky`, `lint-staged`, `commitlint`, `@faker-js/faker`, `k6` (load tests), `gitleaks`, `semgrep`/CodeQL, `trivy`, `syft`.

### 4.3 Web apps (`dashboard`, `admin`)

React 19, Vite, TypeScript (strict), React Router, **TanStack Query** (server state), **React Hook Form + Zod** (forms using the shared contracts), Tailwind CSS, **Recharts** (charts), **MapLibre GL JS** (maps), `vitest` + Testing Library, `playwright` (end-to-end and accessibility). Maps use **self-hosted Protomaps tiles in an Indian bucket** so viewing a route never sends coordinates to a foreign tile server.

### 4.4 Added to the mobile app

`expo-secure-store` (tokens in Keychain/Keystore), `expo-network`, `expo-background-task`, `expo-apple-authentication`, the shared `api-client`.

### 4.5 Deliberately NOT used

`bcrypt`/`bcryptjs` (you asked for Argon2), `jsonwebtoken`, `passport` (opaque, heavy), `moment`, `lodash` as a habit, ORMs that build SQL strings from input, GraphQL, cookie sessions for the mobile app, any analytics SDK that ships location or device ids to foreign servers.

---

## 5. Third-party services and data residency

All data stays in India. Each service below was chosen or constrained for that reason. **Verify each provider's current regions and terms at signup**; this table is the plan, not a guarantee from them.

| Service                                                                                                                      | Purpose                                                 | Residency and notes                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AWS Mumbai (`ap-south-1`)** (recommended): RDS PostgreSQL, S3, SES, ECS Fargate (or EC2), Secrets Manager, CloudWatch, KMS | Database, files, email, containers, secrets, logs, keys | Everything in one Indian region; backups and logs also in India. A second Indian region (Hyderabad `ap-south-2`) can hold cross-region backups later. Alternatives: Azure Central India, Google `asia-south1`, or Fly.io Mumbai + a managed Postgres in India |
| **Google Sign-In / Sign in with Apple**                                                                                      | Identity                                                | Only the signed ID token reaches us. Sign-in itself happens on Google/Apple                                                                                                                                                                                   |
| **Cloudflare in front of the API**                                                                                           | WAF, DDoS, TLS                                          | **Traffic transits Cloudflare's global network**, so it is not strictly India-only in transit. For the strictest reading, use AWS WAF + ALB in Mumbai instead. You decide (section 17)                                                                        |
| **Sentry**                                                                                                                   | Error tracking                                          | Sentry has no India region. Plan: scrub aggressively (no bodies, tokens, coordinates, emails) so nothing personal leaves India, or self-host Sentry or use CloudWatch only                                                                                    |
| **AWS SES (Mumbai)**                                                                                                         | Verification, reset and security emails                 | Indian region; DKIM/SPF/DMARC configured                                                                                                                                                                                                                      |
| **Protomaps (self-hosted tiles)**                                                                                            | Maps in the web apps                                    | Static file in our S3; no third-party tile server sees map views                                                                                                                                                                                              |
| **Breached-password check**                                                                                                  | Reject known-leaked passwords                           | Local `zxcvbn` always; the HIBP range API (sends only a 5-character hash prefix abroad) is **off by default** because of the India-only rule                                                                                                                  |
| **Play Integrity / Apple App Attest**                                                                                        | Prove the request comes from the real app               | Phase 5. The attestation exchange touches Google/Apple only                                                                                                                                                                                                   |
| **Reverse geocoding**                                                                                                        | Place names                                             | Phone-side today; server-side later through a provider that allows storing results, evaluated for residency first                                                                                                                                             |

No GPS route or photo is ever sent to any service other than our own database and bucket.

---

## 6. Data model (PostgreSQL)

Conventions: `uuid` primary keys (client-generated **UUIDv7** for synced rows so offline creation is safe); `created_at`, `updated_at timestamptz`; soft deletes with `deleted_at` on synced rows; every user-owned table has `user_id` first in its indexes; metres, seconds and m/s as in the app. **Row-level security (RLS)** is enabled on every user-owned table (policy: owner, or a viewer allowed by visibility rules), so even a forgotten `WHERE` cannot leak private data. The API sets `app.user_id` per request inside the transaction.

### 6.1 Identity, sessions and security

| Table                  | Key columns                                                                                                                                                                                                                                                                                                                                                                                                                | Notes                                                                                                    |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `users`                | `id`, `display_name`, `username` (citext, unique), `avatar_media_id`, `bio`, `locale`, `date_of_birth_confirmed_18` (bool + `confirmed_at`), `profile_visibility` (`public`/`followers`/`private`, default `followers`), `default_activity_visibility` (default `followers`), `role` (`user`/`moderator`/`admin`/`superadmin`), `status` (`active`/`suspended`/`pending_deletion`/`deleted`), `last_seen_at`, `created_at` | Role is read from the database on every request, never trusted from a token claim alone                  |
| `auth_identities`      | `id`, `user_id`, `provider` (`google`/`apple`/`password`), `provider_subject`, `email` (citext), `email_verified_at`                                                                                                                                                                                                                                                                                                       | unique(`provider`, `provider_subject`); identity is the provider's stable subject, never the email alone |
| `password_credentials` | `user_id` (pk), `password_hash` (Argon2id encoded string), `hash_params_version`, `updated_at`, `failed_attempts`, `locked_until`, `must_change`                                                                                                                                                                                                                                                                           | Only the hash is stored; see 8.2                                                                         |
| `email_tokens`         | `id`, `user_id`, `purpose` (`verify_email`/`reset_password`), `token_hash` (sha-256), `expires_at`, `used_at`, `created_at`                                                                                                                                                                                                                                                                                                | Single use, 30-minute life, hashed at rest                                                               |
| `mfa_totp`             | `user_id` (pk), `secret_encrypted` (AES-GCM with a KMS key), `confirmed_at`, `last_used_step`                                                                                                                                                                                                                                                                                                                              | Replay of a used code is rejected                                                                        |
| `mfa_recovery_codes`   | `id`, `user_id`, `code_hash` (Argon2id), `used_at`                                                                                                                                                                                                                                                                                                                                                                         | 10 codes, shown once                                                                                     |
| `sessions`             | `id`, `user_id`, `device_id`, `client` (`mobile`/`dashboard`/`admin`), `refresh_token_hash`, `family_id`, `rotated_from`, `created_at`, `expires_at`, `revoked_at`, `revoked_reason`, `ip_hash`, `user_agent`                                                                                                                                                                                                              | Rotating refresh tokens with reuse detection (8.1)                                                       |
| `devices`              | `id`, `user_id`, `platform`, `app_version`, `os_version`, `first_seen_at`, `last_seen_at`                                                                                                                                                                                                                                                                                                                                  |                                                                                                          |
| `consents`             | `id`, `user_id`, `kind`, `version`, `granted_at`, `withdrawn_at`                                                                                                                                                                                                                                                                                                                                                           | Evidence for DPDP (10)                                                                                   |
| `deletion_requests`    | `id`, `user_id`, `requested_at`, `execute_after` (+7 days), `completed_at`                                                                                                                                                                                                                                                                                                                                                 |                                                                                                          |
| `audit_log`            | `id`, `at`, `actor_user_id`, `actor_role`, `action`, `entity`, `entity_id`, `ip_hash`, `user_agent`, `reason`, `metadata` (jsonb, no coordinates or secrets)                                                                                                                                                                                                                                                               | Append-only; the application role has INSERT and SELECT only                                             |

### 6.2 Activities

| Table                   | Key columns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Notes                                                                                                                                                                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activities`            | `id`, `user_id`, `sport_type`, `title`, `notes`, `started_at`, `ended_at`, `timezone_offset_minutes`, `local_date`, `distance_m`, `elapsed_s`, `moving_s`, `avg_speed_mps`, `max_speed_mps`, `avg_moving_speed_mps`, `stop_count`, `elevation_gain_m`, `elevation_loss_m`, `best_1k_s`, `best_5k_s`, `best_10k_s`, `place_name`, `start_lat`, `start_lon` (rounded ≈100 m), `bbox`, `route_preview` (jsonb ≤150 pts, **already privacy-zone safe for viewers**), `visibility` (`private`/`followers`/`public`), `validation_status` (`ok`/`flagged`/`rejected`), `validation_notes`, `version`, `created_at`, `updated_at`, `deleted_at` | CHECK constraints (distance ≥ 0, `ended_at ≥ started_at`, `moving_s ≤ elapsed_s`, enums). Indexes: (`user_id`, `started_at` desc, `id`), (`user_id`, `local_date`), (`user_id`, `sport_type`), (`user_id`, `updated_at`); trigram index on `title`, `notes`, `place_name` |
| `activity_tracks`       | `activity_id` (pk), `user_id`, `encoding` (`gzip-json-v1`), `point_count`, `data` (bytea), `sha256`, `size_bytes`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | One row per activity; the full recording, compressed. Owner (and admins with a logged reason) only: followers get a privacy-zone-trimmed preview, not the raw track                                                                                                       |
| `activity_pauses`       | `id`, `activity_id`, `user_id`, `paused_at`, `resumed_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |                                                                                                                                                                                                                                                                           |
| `activity_comments`     | `id`, `activity_id`, `author_id`, `body` (≤500), `created_at`, `deleted_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Visible to whoever can see the activity; removable by author, activity owner, or a moderator                                                                                                                                                                              |
| `activity_kudos`        | `activity_id`, `user_id`, `created_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | pk(`activity_id`, `user_id`)                                                                                                                                                                                                                                              |
| `activity_achievements` | `id`, `activity_id`, `user_id`, `kind`, `value`, `previous_value`, `computed_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | **Derived on the server** from recomputed metrics with the shared `domain` code; never taken from the client                                                                                                                                                              |
| `user_settings`         | `user_id` (pk), `units`, `theme`, `default_map_style`, `audio_cues`, `haptics`, `version`, `updated_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |                                                                                                                                                                                                                                                                           |
| `weekly_goals`          | `user_id`, `sport_type`, `metric`, `target`, `version`, `updated_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | pk(`user_id`, `sport_type`)                                                                                                                                                                                                                                               |
| `user_privacy_zones`    | `id`, `user_id`, `center_lat_enc`, `center_lon_enc`, `radius_m` (100 to 1000), `label`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Centre coordinates **encrypted at rest**; applied when anyone other than the owner views a route                                                                                                                                                                          |

### 6.3 Social

| Table           | Key columns                                                                                                                                                                                                    | Notes                                                                                    |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `follows`       | `follower_id`, `followee_id`, `status` (`pending`/`accepted`), `created_at`                                                                                                                                    | pk(`follower_id`, `followee_id`); following a non-public profile needs approval          |
| `blocks`        | `blocker_id`, `blocked_id`, `created_at`                                                                                                                                                                       | A block hides both sides from each other everywhere (feed, search, challenges, comments) |
| `reports`       | `id`, `reporter_id`, `target_type` (`user`/`activity`/`comment`/`challenge`), `target_id`, `reason`, `details`, `status` (`open`/`reviewing`/`actioned`/`dismissed`), `handled_by`, `handled_at`, `created_at` | The moderation queue                                                                     |
| `notifications` | `id`, `user_id`, `kind`, `actor_id`, `entity_type`, `entity_id`, `created_at`, `read_at`                                                                                                                       | In-app only at first (new follower, kudos, comment, challenge invite or result)          |

### 6.4 Challenges

| Table                    | Key columns                                                                                                                                                                                                                                                                                                                                                                                                                         | Notes                                                                                                                   |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `challenges`             | `id`, `creator_id`, `title`, `description`, `metric` (`distance`/`moving_time`/`elevation_gain`/`activity_count`/`longest_activity`), `sport_types` (array), `target_value` (nullable: "first to reach" mode), `starts_at`, `ends_at`, `visibility` (`invite_only`/`followers`/`public`), `max_participants` (default 50), `status` (`draft`/`scheduled`/`active`/`ended`/`cancelled`), `rules_version`, `created_at`, `updated_at` | CHECK: `ends_at > starts_at`, maximum length 90 days                                                                    |
| `challenge_participants` | `challenge_id`, `user_id`, `status` (`invited`/`joined`/`declined`/`left`/`disqualified`), `invited_by`, `joined_at`, `disqualified_reason`, `progress_value` (cached), `last_progress_at`                                                                                                                                                                                                                                          | pk(`challenge_id`, `user_id`)                                                                                           |
| `challenge_entries`      | `id`, `challenge_id`, `user_id`, `activity_id`, `value`, `counted_at`                                                                                                                                                                                                                                                                                                                                                               | unique(`challenge_id`, `activity_id`). Rebuilt by a job whenever a participant's activity is created, edited or deleted |
| `challenge_results`      | `challenge_id`, `user_id`, `final_value`, `rank`, `finished_at`                                                                                                                                                                                                                                                                                                                                                                     | Frozen when the challenge ends so later edits cannot change history                                                     |

Scoring rules (all in `packages/domain`, unit-tested):

- Only **server-validated** activities (`validation_status = ok`) that **start inside the window and after the participant joined** count. Flagged or rejected activities do not.
- Deleting or editing an activity recalculates; a participant cannot add a past activity by backdating, because `started_at` is checked against the GPS track.
- Ranking: highest value wins; ties go to whoever reached it first (`last_progress_at`).
- A moderator or the creator can disqualify a participant with a reason; every such action is audited.

### 6.5 Sync, rollups and operations

| Table                          | Key columns                                                                                                                                                            | Notes                                                                                                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `media_assets`                 | `id`, `user_id`, `kind`, `storage_key`, `content_type`, `size_bytes`, `width`, `height`, `sha256`, `status` (`pending`/`ready`/`rejected`), `created_at`, `deleted_at` | Verified and re-encoded before `ready`                                                                                                                             |
| `sync_changes`                 | `seq`, `user_id`, `entity`, `entity_id`, `op`, `version`, `changed_at`, `device_id`                                                                                    | Append-only; devices pull "changes after `seq`"                                                                                                                    |
| `idempotency_keys`             | `user_id`, `key`, `request_hash`, `response_status`, `response_body`, `created_at`                                                                                     | A retry returns the first answer; expires after 24 h                                                                                                               |
| `user_daily_stats`             | `user_id`, `local_date`, `sport_type`, `activity_count`, `distance_m`, `moving_s`, `elevation_gain_m`, `max_speed_mps`                                                 | **Rollup** kept up to date in the same transaction as the activity write; powers the personal dashboard in milliseconds. Rebuildable from `activities` at any time |
| `platform_daily_stats`         | `date`, `signups`, `active_users`, `activities`, `distance_m`, `challenges_started`, `reports_opened`                                                                  | Rolled up nightly; powers the admin dashboard. Aggregate only, no personal data                                                                                    |
| `feature_flags`                | `key`, `enabled`, `rollout_percent`, `updated_by`, `updated_at`                                                                                                        | Admin-controlled kill switches                                                                                                                                     |
| `rate_limit_events` (optional) | `at`, `key_hash`, `route`, `blocked`                                                                                                                                   | For abuse review                                                                                                                                                   |

Total: about 33 tables. Migrations are forward-only SQL files reviewed like code.

---

## 7. API design

Base `https://api.<domain>/v1`. JSON only. Errors follow **RFC 9457** (`type`, `title`, `status`, `detail`, `requestId`); no stack traces or internals ever reach a client. Every response carries `X-Request-Id`.

### 7.1 Endpoint groups

| Group                                                 | Endpoints                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Health                                                | `GET /healthz`, `GET /readyz`                                                                                                                                                                                                                                                               |
| Auth                                                  | `POST /auth/google`, `/auth/apple`, `/auth/register` (email+password), `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/logout-all`; `POST /auth/password/forgot`, `/auth/password/reset`; `POST /auth/email/verify`; `POST /auth/mfa/setup`, `/auth/mfa/confirm`, `/auth/mfa/verify` |
| Me                                                    | `GET/PATCH/DELETE /me`; `GET /me/export`; `GET/PUT /me/settings`, `/me/goals`; `GET/POST/DELETE /me/privacy-zones`; `GET/DELETE /me/sessions`                                                                                                                                               |
| Activities                                            | `GET /activities` (filters, search, cursor), `GET/PUT/PATCH/DELETE /activities/:id`, `GET/PUT /activities/:id/track`; comments and kudos sub-routes; `POST /activities/import` (first-sign-in import, batched)                                                                              |
| Personal dashboard                                    | `GET /me/stats/summary`, `/me/stats/series?from&to&bucket&type`, `/me/stats/records`, `/me/stats/heatmap`, `/me/stats/breakdown`                                                                                                                                                            |
| Social                                                | `GET /users/:id` (profile as the viewer may see it), `POST/DELETE /users/:id/follow`, `GET /me/followers                                                                                                                                                                                    | following                                                                                                                         | follow-requests`, `POST /me/follow-requests/:id/accept                                                  | reject`, `POST/DELETE /users/:id/block`, `POST /reports`, `GET /feed`(followed users),`GET /notifications` |
| Challenges                                            | `POST /challenges`, `GET /challenges`, `GET/PATCH /challenges/:id`, `POST /challenges/:id/invite`, `POST /challenges/:id/join                                                                                                                                                               | leave                                                                                                                             | accept                                                                                                  | decline`, `GET /challenges/:id/leaderboard`, `GET /challenges/:id/results`, `POST /challenges/:id/cancel`  |
| Sync                                                  | `GET /sync/changes`, `POST /sync/push`                                                                                                                                                                                                                                                      |
| Media                                                 | `POST /media/uploads`, `POST /media/:id/complete`, `GET /media/:id`                                                                                                                                                                                                                         |
| Admin (separate router, `admin` client sessions only) | `GET /admin/users`, `GET /admin/users/:id`, `POST /admin/users/:id/suspend                                                                                                                                                                                                                  | restore`, `GET /admin/reports`, `POST /admin/reports/:id/action`, `GET /admin/challenges`, `POST /admin/challenges/:id/disqualify | cancel`, `GET /admin/metrics/*`, `GET /admin/audit`, `GET/PUT /admin/flags`, `GET /admin/system/health` |

### 7.2 Conventions

- **Auth:** bearer access token on everything except health and `/auth/*`. Web apps send the refresh token only in an `HttpOnly; Secure; SameSite=Strict` cookie (8.4).
- **Pagination:** opaque keyset **cursors**; `limit` capped at 100; never `OFFSET` on large tables.
- **Concurrency:** rows carry a `version`; writes use `If-Match`; conflicts return `409` with the current row. Measurements are immutable after upload; title, notes, visibility and settings are last-writer-wins per field.
- **Idempotency:** `Idempotency-Key` on creates and uploads.
- **Search and filters** run in SQL on the server, scoped to what the viewer may see.

### 7.3 Server-side validation of uploaded activities

The server decompresses the track, checks coordinates, timestamp order and plausible speeds for the sport, **recomputes** distance, moving time, max speed, elevation and best 1/5/10 km windows with `packages/domain`, and compares them with what the phone claimed. A mismatch beyond tolerance marks the activity `flagged` (kept for the owner, excluded from challenges and records, visible to moderators). Achievements and challenge scores use only the recomputed values.

### 7.4 Limits

JSON body 256 KB; track upload 5 MB compressed and 100,000 points; images 8 MB and 4096 × 4096 px; 200 items per sync push; 15 s request timeout (60 s for track upload); every list capped.

---

## 8. Authentication, passwords and the web apps

### 8.1 Tokens and sessions

1. Sign-in (Google, Apple, or password) ends with the same result: a **short-lived access token** and a **rotating refresh token**.
2. **Access token:** JWT signed with ES256 (or EdDSA), 10 minutes, claims `sub`, `sid`, `client`, `iat`, `exp`, `aud`, `iss`; `kid` header so keys rotate without signing everyone out. The user's **role is re-read from the database** on each request (a demoted admin loses power immediately).
3. **Refresh token:** 256-bit random value, 30 days (admin sessions: 8 hours, no sliding extension), stored only as a **SHA-256 hash**. Each use rotates it within the same `family_id`.
4. **Reuse detection:** a refresh token that is presented twice means theft; the whole family is revoked, an audit entry is written, and the user is signed out everywhere.
5. Revocation (`logout`, `logout-all`, admin suspension) takes effect within a minute through a short-lived revocation cache.
6. Provider ID tokens are verified for signature, issuer, **audience (our client ids only)**, expiry and a server-issued **nonce**; the account is matched by the provider's stable `sub`.

### 8.2 Passwords: Argon2id

- **Algorithm:** Argon2id via the `argon2` package. Starting parameters follow OWASP guidance: **memory 64 MiB, 3 iterations, parallelism 1, 16-byte random salt, 32-byte output**; the encoded string stores its own parameters, so we can raise them later and **re-hash transparently at the next successful login** (`needsRehash`).
- **Pepper:** before hashing, the password is passed through HMAC-SHA-256 with a secret **pepper** that lives in the secret manager, not the database. A database leak alone cannot be cracked offline.
- **Concurrency guard:** Argon2 is deliberately memory-hungry, so hashing runs through a small semaphore (for example 4 at a time) and a login-specific rate limit; otherwise login becomes a cheap way to exhaust memory.
- **Policy:** at least 12 characters, no composition rules, a maximum of 128 (blocks absurd inputs), `zxcvbn` score of at least 3, not equal to the email or username. Spaces and Unicode allowed. Normalised with NFKC before hashing.
- **Login hardening:** one generic error for "no such user" and "wrong password"; a **dummy hash** is verified when the user does not exist so timing is the same; per-account failure counter with exponential back-off and temporary lock; per-IP limits; alerts on bursts.
- **Reset:** email link with a single-use, 30-minute, hashed token; resetting revokes every session.
- **MFA:** TOTP (`otplib`) is **mandatory for admin accounts** and optional for users; secrets are encrypted with a KMS key; each code works once; recovery codes are hashed with Argon2id. Admin accounts are created by an operator script, never by public registration.
- **Never:** passwords or hashes in logs, error messages, analytics or backups of logs; no password hints; no security questions.

### 8.3 Mobile app

Tokens live in `expo-secure-store`. The app gets a nonce from the server before Google/Apple sign-in. Certificate pinning is optional later.

### 8.4 Web apps (dashboard and admin)

A browser is a hostile environment, so the web apps use a different, stricter model:

- The **access token lives only in memory** (lost on refresh by design). The **refresh token is an `HttpOnly; Secure; SameSite=Strict` cookie** scoped to the refresh path, so JavaScript can never read it.
- The refresh endpoint requires a custom header and an **Origin check** (CSRF defence); other endpoints use the bearer header, which browsers do not attach automatically.
- **CORS** allows exactly the two web origins; nothing else.
- Strict **Content-Security-Policy** (no inline scripts, no third-party scripts), `frame-ancestors 'none'`, `Referrer-Policy`, `Permissions-Policy`. No analytics or ad scripts.
- **Admin app** is a separate deployment on its own subdomain, stricter than the dashboard: MFA required, 8-hour sessions, re-authentication (password + code) for destructive actions, optional IP allow-list, no social login.
- Standard **XSS hygiene**: React escaping, no `dangerouslySetInnerHTML`, user text rendered as text, URLs validated.

---

## 9. Security

### 9.1 Threat model summary

Crown jewel: **location history** (it reveals homes, workplaces and routines). Threats: reading another user's data (IDOR), token theft, stalking through social features, forged activities to win challenges, abusive content, malicious uploads, a compromised dependency, a leaked secret, an insider or a database dump, and an attacker with an admin login. The full model lives in `docs/security/threat-model.md` and is updated with every phase.

### 9.2 OWASP API Security Top 10 (2023)

| Risk                                       | Controls                                                                                                                                                                                         | Proof                                                                                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API1 Broken object-level authorization     | Every query scoped by the verified user; visibility, follow and block rules in one `policy` module per resource; **Postgres RLS** as a second wall; unguessable UUIDs (not relied on as secrets) | Authorization matrix test: for each endpoint, user B, a blocked user, a non-follower and an anonymous caller must get `404`/`403` on user A's private data |
| API2 Broken authentication                 | Verified provider tokens with nonce; Argon2id with pepper; MFA for admins; rotating hashed refresh tokens with reuse detection; strict `alg`, `aud`, `iss`                                       | Tests: tampered, expired, wrong-audience and `alg:none` tokens, replayed nonce, reused refresh token, timing equalisation                                  |
| API3 Broken property-level authorization   | Explicit response DTOs; explicit write allow-lists; Zod `.strict()` rejects unknown fields (`role`, `user_id`, `version`…)                                                                       | Mass-assignment tests                                                                                                                                      |
| API4 Unrestricted resource consumption     | Size, point-count and pagination caps; rate limits per IP, user and route; timeouts; DB `statement_timeout`; image pixel caps; Argon2 concurrency guard                                          | k6 abuse scenarios, oversized-payload tests                                                                                                                |
| API5 Broken function-level authorization   | Admin router isolated, requires `client=admin` session, role re-read from the DB, MFA, re-auth for sensitive actions; every route declares its auth requirement                                  | A test walks the route table and fails if any route has no declared policy                                                                                 |
| API6 Unrestricted sensitive business flows | Challenge scoring uses only server-recomputed activities; plausibility checks; join/invite limits; rate limits; (later) app attestation                                                          | Forged-track and backdating tests                                                                                                                          |
| API7 SSRF                                  | The server fetches no user-supplied URL; image verification reads only our own bucket by key                                                                                                     | Lint rule against outbound HTTP outside adapters                                                                                                           |
| API8 Security misconfiguration             | `helmet`, HSTS, strict CORS allow-list, config validated at boot, least-privilege DB roles, non-root read-only container, no stack traces                                                        | Header snapshot test, image scan                                                                                                                           |
| API9 Improper inventory management         | Versioned `/v1`, OpenAPI generated from schemas, route inventory test, deprecation policy                                                                                                        | OpenAPI diff in CI                                                                                                                                         |
| API10 Unsafe consumption of APIs           | Provider tokens verified cryptographically; provider responses Zod-validated; timeouts; no redirects followed                                                                                    | Malformed-provider-payload tests                                                                                                                           |

### 9.3 Social and challenge specific controls

- **Visibility:** `private` / `followers` / `public` per activity (default `followers`, new accounts default stricter if you prefer), enforced in one place and by RLS.
- **Privacy zones** are applied on the server whenever anyone but the owner reads a route or preview; raw tracks are owner-only (admins need a logged reason). Rounded start points in lists.
- **Anti-stalking:** no live location sharing; no "nearby users"; follow requests for non-public profiles; blocking is symmetric and immediate; usernames can be changed but not enumerated (search needs at least 3 characters, is rate-limited and only matches users whose profile visibility allows it).
- **Abuse:** report buttons everywhere; rate limits on follows, comments and invites; comment length cap; basic profanity and link filtering (configurable); moderators can hide content; suspended users disappear from social surfaces.
- **Challenge integrity:** server recomputation, `flagged` exclusion, audited disqualification, frozen results, participant caps, maximum duration.

### 9.4 Cross-cutting controls

- **Injection:** parameterised queries only (Prisma Client and `$queryRaw` tagged templates; `$queryRawUnsafe` and `$executeRawUnsafe` are banned by lint); `LIKE` input escaped; lint rule bans template-literal SQL.
- **Transport:** TLS 1.2+, HSTS, HTTP redirected; the app talks only to `https://`.
- **Uploads:** presigned PUT limited by size, type and checksum; the server re-reads the object, checks magic bytes, **re-encodes with `sharp`** (drops EXIF and embedded payloads), caps pixels, stores under random keys, serves only through short-lived signed URLs; bucket private, no listing.
- **Secrets:** only in AWS Secrets Manager; loaded and validated at boot; separate per environment; rotation runbook; `gitleaks` in pre-commit and CI.
- **Database:** application role cannot run DDL, cannot delete from `audit_log`, no superuser; migrations use a separate role; TLS required; statement and idle timeouts; encrypted at rest with KMS; nightly backups plus point-in-time recovery in India; **restore tested quarterly**.
- **Container:** multi-stage, non-root, read-only filesystem, no shell, `npm ci --omit=dev`, one process per container, Trivy scan blocks high severity.
- **Supply chain:** lockfile committed, `npm ci` only, Dependabot weekly, `npm audit` in CI, Actions pinned by SHA, SBOM published, install scripts reviewed.
- **Logging:** structured, request-id correlated, **redaction** of tokens, emails and coordinates; bodies never logged; IPs stored hashed; retained 30 days in India; admin access and data exports always audited.
- **Admin safety:** least privilege roles, MFA, short sessions, reason required to view a user's private data or raw track, every action in `audit_log`, no ability to read passwords or tokens (they do not exist in readable form).

### 9.5 Honest limits

- A **modified app or rooted phone** can skip the helmet gate and fake GPS. Server plausibility checks catch crude fakes (teleporting, impossible speeds, totals that do not match the track), not a careful spoof. For stakes like prizes, add app attestation and human review.
- **Provider account takeover** (Google/Apple) is outside our control; we can revoke sessions and audit anomalies.
- Security is **never finished**: the plan includes dependency updates, log review, an incident runbook and a yearly review.

---

## 10. Compliance (India, DPDP Act 2023) and legal work

You have no privacy policy or terms yet. These are blocking for launch.

1. **Privacy policy and terms of service:** required by DPDP (notice and consent), Google Play and the App Store. I will provide editable drafts and a **data map** (what we collect, why, where, retention, who sees it) for a lawyer to review.
2. **Consent and notice:** consent screens recorded in `consents` with the policy version; withdrawal supported.
3. **Children:** DPDP treats under-18s specially (verifiable parental consent, no tracking). For a small adult audience, the simplest path is an **18+ confirmation at sign-up** (`date_of_birth_confirmed_18`). Decision in section 17.
4. **Rights:** access and export (`/me/export`), correction, **erasure** (deletion with a 7-day grace period, then hard delete of rows, tracks and media, including backups on their rotation), and a published **grievance contact**.
5. **Breach process:** a written runbook for assessing and notifying the Data Protection Board and affected users.
6. **Retention:** soft-deleted rows purged after 30 days; sessions, idempotency keys and sync log pruned on schedule; logs 30 days; audit log kept 1 year.
7. **Minimisation:** no phone numbers, contacts, advertising ids or precise location beyond what an activity needs.

---

## 11. Web dashboards

### 11.1 Personal dashboard (`apps/dashboard`)

Everything about a user's own data, fast because it reads the `user_daily_stats` rollups:

- **Overview:** totals (distance, time, activities, elevation) with period and sport filters.
- **Trends:** weekly/monthly/yearly charts, pace and speed progression, consistency (streaks), goal progress.
- **Records:** personal bests and achievements over time.
- **Calendar heatmap** and a **map explorer** (all routes, filter by sport and date, heat overlay).
- **Activities:** searchable, sortable table with detail pages (route map, splits, elevation, speed or pace charts).
- **Social and challenges:** my challenges, standings, history, followers and following.
- **Account:** sessions and devices (sign out others), privacy zones, visibility defaults, **export all my data**, delete my account.
- Accessibility (WCAG 2.2 AA), responsive, dark mode, no third-party trackers.

### 11.2 Admin dashboard (`apps/admin`)

- **Platform metrics:** sign-ups, active users, activities, distance, challenges, reports (aggregates only).
- **Users:** search, view account status and (with a recorded reason) activity details, suspend or restore, force sign-out, reset MFA with re-authentication.
- **Moderation queue:** reports with context, actions (hide content, warn, suspend), history.
- **Challenges:** list, inspect, cancel, disqualify.
- **System:** health, job status, error rates, feature flags.
- **Audit log viewer:** who did what, when, why; exportable; read-only.
- Separate origin and stricter security (8.4).

---

## 12. Robustness and reliability

- **Boot:** configuration validated with Zod; refuses to start with weak or missing settings (for example, a short pepper or key).
- **Graceful shutdown:** stop accepting connections, finish in-flight requests, drain the pool, exit; readiness flips first.
- **Database:** pool sizing, timeouts, transactions around multi-step writes, optimistic concurrency, keyset pagination, hot queries verified with `EXPLAIN` in tests.
- **Migrations:** forward-only, backward-compatible (add, backfill, switch, then remove) so deploys need no downtime; run by a separate release step with a separate role.
- **Retries and idempotency:** clients back off and retry; the server de-duplicates by idempotency key and client-generated ids.
- **Background jobs** (`pg-boss`): rollups, challenge scoring, retention, media cleanup, deletion execution; all idempotent and safe to repeat.
- **Observability:** request ids, OpenTelemetry traces, RED metrics per route, DB metrics, error tracking, uptime checks, alerts on error rate, latency, refresh-reuse events and failed backups.
- **Failure behaviour:** provider key cache for sign-in outages, uploads degrade alone if storage is down, `503` with `Retry-After` if the database is down.
- **Environments:** `local` (docker-compose: Postgres, MinIO, Mailpit), `staging`, `production`; no shared secrets or data.

---

## 13. Testing strategy

| Layer                   | What                                                                                                                                                                                                                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit                    | Domain logic (reused app tests), policies, token and password services, cursor encoding                                                                                                                                                                                             |
| Integration             | Real Postgres in a container for every run; every endpoint: happy path, validation, conflicts, pagination, RLS                                                                                                                                                                      |
| Security (kept forever) | Authorization matrix (owner, follower, stranger, blocked, anonymous, admin), token attacks, Argon2 behaviour (rehash, timing, lockout), mass assignment, injection strings in every field, oversize bodies, upload tricks, rate limits, header snapshot, CSRF on the refresh cookie |
| Contract                | Mobile, dashboard and admin all import `contracts`; a CI check fails on breaking schema changes                                                                                                                                                                                     |
| End to end              | Playwright for the two web apps including accessibility checks                                                                                                                                                                                                                      |
| Load and soak           | k6 on feed, sync and challenge leaderboards; p95 under 300 ms at planned load; no memory growth over an hour                                                                                                                                                                        |
| Resilience              | Kill the database mid-request, drop connections mid-upload, restart during sync; no duplicates or loss                                                                                                                                                                              |
| Pre-launch              | Structured penetration test with the OWASP API checklist, plus dependency and configuration review                                                                                                                                                                                  |

Quality gates on every pull request: typecheck, lint (including architecture rules), unit and integration tests, coverage floor on domain and security code, `npm audit`, `gitleaks`, static analysis, container scan, OpenAPI diff.

---

## 14. Delivery phases and acceptance criteria

| Phase                         | Scope                                                                                                                                                                                                                                                                 | Done when                                                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **0. Foundation**             | Move the mobile app to `apps/mobile`; extract `packages/domain`; set up workspaces, Turborepo, shared TS and ESLint configs, CI gates, husky/commitlint, the `apps/api` skeleton with config validation, logging, error model, health endpoints, local docker-compose | `npm test` still passes for the whole mobile app after the move; the API boots from the repo root; CI green; invalid config stops boot |
| **1. Auth and security core** | Google, Apple and password accounts, Argon2id + pepper, tokens and rotation, sessions, MFA, email (SES), RLS base, audit log                                                                                                                                          | Full token and password attack suite passes; refresh reuse revokes the family; timing-equalisation test passes                         |
| **2. Activities and stats**   | Schema, upsert, track upload with recomputation, feed query, comments, achievements, rollups, personal stats endpoints, first-sign-in import                                                                                                                          | Authorization matrix green; forged tracks rejected; feed p95 within target on 100k rows                                                |
| **3. Sync**                   | Change log, push/pull, idempotency, conflicts, mobile sync engine, secure token storage                                                                                                                                                                               | Offline create, edit on two devices and reconnect converge with no duplicates                                                          |
| **4. Social**                 | Follows, visibility, privacy zones, blocks, reports, notifications, social feed                                                                                                                                                                                       | Visibility matrix tests pass; privacy-zone trimming proven; block is symmetric everywhere                                              |
| **5. Challenges**             | Create, invite, join, scoring jobs, leaderboards, results, moderation hooks                                                                                                                                                                                           | Scoring tests (ties, edits, deletes, backdating, flagged) pass; results frozen at end                                                  |
| **6. Dashboards**             | `apps/dashboard` and `apps/admin`                                                                                                                                                                                                                                     | End-to-end and accessibility tests pass; admin MFA and audit enforced                                                                  |
| **7. Media and hardening**    | Image uploads, app attestation, deletion and export, backups and restore drill, load and soak, penetration test, runbooks and alerts                                                                                                                                  | Launch checklist signed off; restore proven; no open high or critical findings; privacy policy and terms published                     |

Each phase ends with: green tests, new security tests for that phase, updated OpenAPI and docs, an ADR for each decision, and a short "what we did not do" note.

### Phase 0 as built

Built and verified (typecheck, lint, tests all green):

- **Monorepo:** the mobile app moved to `apps/mobile` with all 250 tests, typecheck and lint unchanged, and the web screenshot suite passing. npm workspaces + Turborepo (`npm run check` runs everything). Shared `packages/config-typescript` (strict) and `packages/config-eslint` (strict type-checked rules, security rules, and layering rules that fail the build if a service imports HTTP or a controller imports the database).
- **`packages/contracts`:** shared Zod schemas (ids, keyset pagination, RFC 9457 problem details, health responses) with tests.
- **`apps/api`:** Express 5 + TypeScript skeleton: fail-fast validated config (production requires TLS to the database and https origins), typed error model that only ever returns `application/problem+json`, structured logging with redaction, request ids, security headers, strict CORS allow-list, body-size/JSON/content-type guards, request timeout, health and readiness endpoints, graceful shutdown, composition root, **Prisma 7** wired through the `pg` driver adapter with the extensions migration. 33 tests including header snapshots, CORS attack cases, log-redaction and error-leak checks.
- **Repo tooling:** commitlint + husky + lint-staged, Prettier, EditorConfig, `.nvmrc`, CODEOWNERS, PR template, Dependabot, CI workflow (quality, API against real Postgres, security scans), accepted-risks register.

Not verified here (no Docker daemon or PostgreSQL available on this machine): `prisma migrate deploy` and the real-database tests (they run in CI through a Postgres service container and are skipped locally unless `TEST_DATABASE_URL` is set), the Dockerfile build, and the CI workflows themselves (first run happens when this is pushed). GitHub Actions are pinned by tag, not yet by commit SHA (marked TODO; Dependabot will maintain SHAs).

Deferred to the phases they belong to: `packages/domain` extraction (Phase 2), `apps/dashboard` and `apps/admin` (Phase 6), `api-client` (Phase 3), database tables (Phases 1 to 5).

### Phase 1 as built

Built and verified on this machine: typecheck, lint (0 errors; 5 warnings from the security plugin on test code and a version regex), and **157 API tests** (82 of them against a real PostgreSQL 17 (embedded PGlite from `prisma dev`, with the real migration files applied and every request running as the unprivileged `stride_app` role.

- **Database:** migration `0001_phase1_auth_and_flags` (12 tables, enums, constraints), row-level security with `FORCE`, `app_user_id()` / `app_is_system()`, insert-only `audit_log`, grants for `stride_app`. Mutation check done: with RLS switched off in the migration, the isolation tests fail (6 of 10), so they do detect a missing policy.
- **Security primitives:** Argon2id + pepper + concurrency gate, zxcvbn policy, ES256 tokens, opaque refresh tokens, AES-256-GCM, TOTP with replay protection, recovery codes (27 unit tests including `alg:none`, HS256 key confusion, wrong key, unknown `kid`, wrong audience and type).
- **Feature flags:** registry, evaluator, service with cache, `requireFlag`, `GET /v1/flags`, admin read and update with audit (ADR 0005). 11 unit and 10 integration tests.
- **Auth:** register, verify email, login, forgot and reset password, Google and Apple (nonce), refresh with rotation and reuse detection, logout and logout-all, TOTP enrol and verify (self-service and forced-at-login for staff), recovery codes, `GET /v1/me`, web cookie with CSRF defence, rate limits (ADR 0006).
- **Admin accounts:** `npm run admin:create -- --email ... --name ... [--role admin|superadmin|moderator]` (operator only; there is no HTTP route that creates staff, and a test asserts it).
- **Attack tests that pass:** token tampering, forged algorithm, refresh reuse and simultaneous refresh, lockout and unlock, account-enumeration equality (register, login, forgot), **login timing equalisation** (unknown email vs wrong password, ratio measured at about 1.0 after a fix: before it, an unknown email answered in half the time), CSRF and wrong-origin cookies, mass-assignment rejection, role re-read per request, suspended account cut off immediately, RLS isolation, audit log append-only, CORS and security headers, rate-limit 429.

**Found and fixed while testing:** (1) an unknown email returned about twice as fast as a wrong password because it skipped the failure bookkeeping, a real enumeration timing leak; both paths now run the same queries and writes. (2) A password made of the user's own name with digits in between was accepted by zxcvbn; the policy now rejects passwords that contain the user's name or email local part.

**Not verified (be aware):** real Google and Apple token verification and real SES sending (only fakes: needs real client ids, an Apple service id and a verified SES domain); the Docker image and the CI workflow (first run on push); behaviour with more than one database connection under concurrency; the in-memory rate limits with more than one instance (see `docs/security/accepted-risks.md`). Privacy policy and terms are still not written and block launch. The mobile app is not connected to the API yet (Phase 3).

**What we did not do (by design):** account deletion and export, notifications beyond the two emails, social features, app attestation, scheduled cleanup of expired rows (Phase 2), the dashboards (Phase 6).

### Feature flags (cross-cutting, built in Phase 1, used by every later phase)

Every user-facing capability ships behind a flag, so we can turn it on or off per **client** (mobile, dashboard, admin), **platform** (iOS, Android, web), **role**, **app version**, **percentage of users** or **named users**, without a release. This answers "where to show and where not", and gives us an instant kill switch.

- **Registry in code** (`apps/api/src/modules/flags/flag.registry.ts`): every flag is declared once, with a typed key, description, owner, kind (`release`, `ops` kill switch or `permission`), default, and whether clients may read it. Unknown keys always evaluate to **off**; a typo can never switch something on.
- **Rules in the database** (`feature_flags` table): master switch, rollout percent (sticky: the same user always lands in the same bucket), allowed clients, platforms, roles, minimum app version, allow-list and deny-list of users. A row overrides the registry default.
- **One evaluator**, pure and unit-tested. Order: deny-list, master switch, client, platform, role, minimum version, allow-list (skips rollout), then rollout bucket.
- **Server enforcement:** `requireFlag('auth.google')` on routes. A disabled feature answers `404 feature_disabled`, so hiding a button is never the only protection.
- **Client visibility:** `GET /v1/flags` returns the evaluated flags the caller may see (it works before login, using the `X-Stride-Client`, `X-Stride-Platform` and `X-Stride-App-Version` headers). The mobile app and both dashboards render UI from that, never from hard-coded checks.
- **Operations:** admins read and change flags through `GET /v1/admin/flags` and `PUT /v1/admin/flags/:key` (admin role + MFA session, every change audited with who, what and why). Rules are cached for 15 seconds, so a kill switch takes effect almost immediately.
- **Lifecycle:** each flag has an owner and an intended removal once a feature is fully rolled out; a test fails if a flag is used in code but missing from the registry.

### Phase 1 in detail (Auth and security core)

| Work item            | Notes                                                                                                                                                                                                                                                                                                                                          |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema and migration | `users`, `auth_identities`, `password_credentials`, `email_tokens`, `auth_nonces`, `mfa_totp`, `mfa_recovery_codes`, `sessions`, `devices`, `consents`, `audit_log`, `feature_flags`. Hand-written SQL in the migration: row-level security with `FORCE`, `audit_log` insert-only for the app role, grants for the non-owner `stride_app` role |
| Feature flags        | Registry, evaluator, repository, service with cache, `requireFlag`, `GET /v1/flags`, admin flag endpoints                                                                                                                                                                                                                                      |
| Security primitives  | Argon2id with pepper and concurrency guard, password policy (zxcvbn), JWT (ES256, `kid`) sign and verify, opaque refresh tokens (SHA-256 at rest), AES-256-GCM for TOTP secrets, TOTP with replay protection, constant-time comparison                                                                                                         |
| Sign-in              | Google and Apple ID-token verification with server nonce; email and password register, login, verify email, forgot and reset password; no account enumeration; lockout with back-off; no automatic linking between providers                                                                                                                   |
| Sessions             | Rotating refresh tokens with reuse detection (family revocation), absolute lifetimes (admin 8 h), logout and logout-all, per-request session and role re-check, web refresh in an `HttpOnly` cookie with Origin and custom-header CSRF defence                                                                                                 |
| MFA                  | TOTP enrol, confirm, verify; hashed recovery codes; mandatory for admin and moderator accounts; step-up login challenge                                                                                                                                                                                                                        |
| Admin accounts       | Created only by an operator script (`npm run admin:create`), never by public sign-up; MFA enrolment forced at first login                                                                                                                                                                                                                      |
| Email                | `EmailSender` port with an SES (Mumbai) adapter and a log/in-memory adapter for development and tests                                                                                                                                                                                                                                          |
| Audit                | Append-only audit trail for every sign-in event, token reuse, password change, MFA event and flag change                                                                                                                                                                                                                                       |
| Rate limits          | Per-IP limits on every auth route, stricter on login, reset and register                                                                                                                                                                                                                                                                       |
| Tests                | Real PostgreSQL (including RLS through the non-owner role) for the full flows; a security suite: token attacks (tampered, expired, wrong audience or issuer, `alg:none`, wrong key), refresh reuse, lockout, enumeration equality, CSRF, role re-read, RLS isolation, flag evaluation and enforcement                                          |

Out of Phase 1 (by design): social login linking, account deletion and export, push or email notifications beyond verification and reset, app attestation, the dashboards, mobile app changes (the app is not switched over until Phase 3).

---

## 15. Environment variables (API)

| Variable                                                                               | Purpose                                                                         |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `NODE_ENV`, `PORT`, `LOG_LEVEL`                                                        | Runtime                                                                         |
| `DATABASE_URL`, `DATABASE_MIGRATION_URL`                                               | App role and migration role (TLS required outside local)                        |
| `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEYS`, `JWT_KEY_ID`                                     | Token signing and verification (rotation supported)                             |
| `ACCESS_TOKEN_TTL_SECONDS`, `REFRESH_TOKEN_TTL_DAYS`, `ADMIN_SESSION_HOURS`            | Lifetimes (600, 30, 8)                                                          |
| `PASSWORD_PEPPER`                                                                      | Secret used before Argon2id (from the secret manager; at least 32 random bytes) |
| `ARGON2_MEMORY_KIB`, `ARGON2_TIME_COST`, `ARGON2_PARALLELISM`, `ARGON2_MAX_CONCURRENT` | Hash cost (65536, 3, 1, 4)                                                      |
| `MFA_ENCRYPTION_KEY_ID`                                                                | KMS key for TOTP secrets                                                        |
| `GOOGLE_CLIENT_IDS`, `APPLE_CLIENT_IDS`                                                | Accepted audiences                                                              |
| `S3_BUCKET`, `S3_REGION` (`ap-south-1`), `SES_REGION`, `SES_FROM`                      | Storage and email                                                               |
| `WEB_ORIGINS`                                                                          | Exact dashboard and admin origins (CORS and CSRF)                               |
| `REDIS_URL`                                                                            | Optional until multiple instances                                               |
| `SENTRY_DSN`                                                                           | Optional, scrubbed                                                              |
| `IP_HASH_SALT`                                                                         | Hash IPs in logs and the audit table                                            |

---

## 16. Rough costs (small audience, India)

A small managed Postgres (about 15 to 40 USD a month), one or two small containers (about 15 to 40), S3 and SES (a few dollars), AWS WAF and monitoring (about 10 to 20). Roughly **50 to 120 USD a month** to start, rising with stored tracks, which is why tracks are compressed.

---

## 17. What I still need from you

1. **Move the app to `apps/mobile`?** I recommend yes (a mechanical step, proven by the full test suite). Otherwise the app stays at the root and `apps/` only holds the new apps.
2. **Hosting:** AWS Mumbai (my recommendation, one vendor, all Indian regions) or another provider you prefer?
3. **CDN/WAF:** AWS WAF in Mumbai (strict India-only transit) or Cloudflare (easier, global edge)?
4. **Age rule:** require an **18+ confirmation** at sign-up (simplest for DPDP) or support younger users (needs parental consent flows)?
5. **Who are the first admins** (I will create their accounts by script, with MFA)?
6. **Legal:** should I draft the privacy policy and terms templates and the data map for your lawyer to review?
7. **Domain name:** do you own one for the API and dashboards (for example `api.<domain>`, `app.<domain>`, `admin.<domain>`)?

Once these are confirmed, Phase 0 starts: the repository restructure and the empty, tested backend skeleton, with nothing else changing.

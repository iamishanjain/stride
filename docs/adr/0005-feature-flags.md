# ADR 0005: Feature flags as a core, typed system

Status: accepted (2026-11-30), built in Phase 1

## Context

The product ships in phases to a small audience across three clients (mobile, personal dashboard, admin) and two mobile platforms. We need to say where a feature shows and where it does not, roll out gradually, and switch a feature off instantly without a release.

## Decision

- **A registry in code is the source of truth for what flags exist** (`modules/flags/flag.registry.ts`): key, description, owner, kind (`release`, `ops`, `permission`), default, and whether clients may read it. The type of `requireFlag`/`isEnabled` is the union of registered keys, so an unregistered flag does not compile; a test also scans the source for string-literal flag checks.
- **Rules live in the database** (`feature_flags`): master switch, rollout percent, allowed clients/platforms/roles, minimum app version, allow-list and deny-list. A row overrides the default; a row for an unregistered key is ignored (unknown is always off).
- **One pure evaluator** decides. Order: deny-list, master switch, client, platform, role, minimum version, allow-list (bypasses only the percentage), rollout. Rollout uses a stable hash of `flag:userId`, so the same user stays in or out, widening a rollout never removes anyone, and flags roll out independently. Anonymous callers qualify only at 100%.
- **Enforced on the server**, never only in the UI: a disabled feature answers `404 feature_disabled` (indistinguishable from a route that does not exist).
- **Visible to clients** through `GET /v1/flags`, which returns only flags marked `exposeToClients`, already evaluated for the caller (client, platform and version from `X-Stride-*` headers; role and user from a valid bearer token if present). A header is a hint for targeting, never access control; a verified token's client wins over the header.
- **Changed by admins** through `PUT /v1/admin/flags/:key` (admin role and an MFA-verified session; a reason is required; every change is audited). Rules are cached for `FLAG_CACHE_SECONDS` (default 15); the instance that saved a change sees it immediately.

## Safety rules

- A flag can narrow or disable a feature but never weakens a security control: the second factor, session validation and lockout keep working whatever flags say (`/auth/refresh`, `/auth/logout` and `/auth/mfa/*` are deliberately not flag-gated). The admin console has its own switch (`auth.admin_login`), so turning off public password sign-in cannot lock administrators out.
- Flags are temporary. Each has an owner; when a feature is fully on, delete the registry entry, the checks and the row.

## Consequences

- Every later phase adds its flags first and builds behind them; its routes start with `requireFlag`.
- Flag state is eventually consistent across instances (up to the cache TTL); acceptable for rollout, and the kill-switch delay is at most 15 s.

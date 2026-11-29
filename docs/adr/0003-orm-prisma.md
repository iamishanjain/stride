# ADR 0003: Prisma as the ORM

Status: accepted (2026-11-29). Replaces the Drizzle proposal in the first plan.

## Decision

Prisma 7 with the `pg` driver adapter (`@prisma/adapter-pg`). The schema lives in `apps/api/prisma/schema.prisma`; migrations are forward-only SQL files under `prisma/migrations`, applied with `prisma migrate deploy` by a release step using a separate migration role (`DATABASE_MIGRATION_URL`).

## Rules

1. Row-level security, triggers, check constraints and trigram indexes are **hand-written SQL inside migrations**: Prisma's schema language cannot express them. They are reviewed like code and covered by integration tests.
2. Per request, the API opens an interactive transaction and runs `select set_config('app.user_id', $1, true)` so RLS policies apply to every query in that request.
3. `$queryRawUnsafe` and `$executeRawUnsafe` are forbidden (lint). Raw SQL only through `$queryRaw` / `$executeRaw` tagged templates, which bind parameters.
4. Prisma Client types never leave the repository layer: services see domain types and repository interfaces.
5. The generated client is not committed; `prisma generate` runs before typecheck, lint, test and build.
6. The `DATABASE_URL` application role has no DDL rights.

## Consequences

Good tooling and type safety. Costs: no native RLS, a larger dependency, and a known upstream advisory in Prisma's CLI dependency tree (see `docs/security/accepted-risks.md`).

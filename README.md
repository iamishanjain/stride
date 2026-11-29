# Stride

A running and riding tracker: an Expo (React Native) mobile app, an Express + TypeScript API, and web dashboards, in one monorepo.

```
apps/
  mobile/      Expo app (iOS, Android, web)            -> see apps/mobile/README.md
  api/         Express 5 + TypeScript + Prisma API     -> see apps/api/README.md
  dashboard/   personal web dashboard (planned)
  admin/       admin web dashboard (planned)
packages/
  contracts/         Zod schemas shared by the API and every client
  config-typescript/ strict tsconfig bases
  config-eslint/     shared ESLint rules, including architecture boundaries
infra/         local services (docker-compose) and, later, cloud infrastructure
docs/          plans, ADRs (docs/adr), security notes (docs/security)
```

## Getting started

Requirements: Node 22+ (see `.nvmrc`), npm 11, Docker (for the local database).

```bash
npm install            # installs every workspace
npm run check          # typecheck + lint + test, everything
npm run dev:mobile     # Expo dev server
npm run db:up          # local Postgres (docker compose)
cp apps/api/.env.example apps/api/.env
npm run prisma:migrate:deploy --workspace @stride/api
npm run dev:api        # API on http://localhost:3000  (/healthz, /readyz)
```

Commits follow [Conventional Commits](https://www.conventionalcommits.org) (`feat(api): ...`), enforced by commitlint.

The backend plan, with every table, dependency, service and security control, is in `docs/backend-plan.md`.

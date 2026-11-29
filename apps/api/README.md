# @stride/api

Express 5 + TypeScript + Prisma 7 + PostgreSQL. Architecture and rules: `docs/adr/0002-api-architecture.md` and `docs/adr/0003-orm-prisma.md`.

```
src/
  main.ts           boot, graceful shutdown (the only file that starts a server)
  app.ts            createApp(deps): builds the Express app, no side effects
  container.ts      composition root: the only place concrete classes are wired
  config/           validated environment (fails fast)
  platform/         cross-cutting: http middleware, errors, logging, db
  modules/          feature slices: *.routes -> *.controller -> *.service -> *.repository
prisma/             schema.prisma and forward-only migrations
test/               app, security and integration tests
```

Scripts: `npm run dev|build|start|typecheck|lint|test` (run from this folder or with `--workspace @stride/api`).

## Running the real-database tests locally

The integration suites need a **disposable** PostgreSQL superuser URL in `TEST_DATABASE_URL`. They drop and rebuild the `public` schema, create the unprivileged `stride_app` role, apply the real migrations, and then run every request as that role (so row-level security is exercised). Never point it at a database you care about.

```bash
npx prisma dev            # starts a local PostgreSQL (prints the postgres:// URL); or use any local Postgres
TEST_DATABASE_URL='postgres://postgres:postgres@localhost:51214/template1?sslmode=disable' npm test
```

Without `TEST_DATABASE_URL` those suites are skipped and `npm test` still runs the unit tests.

## Creating the first admin

```bash
npm run admin:create -- --email you@company.com --name "Your Name" --role superadmin
```

Prints a one-time password. Sign in at the admin console (client `admin`); you must set up an authenticator app before you get a session. There is no HTTP endpoint that creates staff.

## Feature flags

Declare a flag in `src/modules/flags/flag.registry.ts` (default off for new features), guard routes with `requireFlag(flags, 'area.feature')`, and let the apps read `GET /v1/flags`. Admins change rules with `PUT /v1/admin/flags/:key`. See `docs/adr/0005-feature-flags.md`.

Never: log tokens or coordinates, use `$queryRawUnsafe`, return a raw error to a client, or add a route without declaring how it is authenticated.

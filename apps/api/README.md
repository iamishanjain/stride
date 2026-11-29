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
Real-database tests need `TEST_DATABASE_URL` (CI provides it); without it they are skipped.

Never: log tokens or coordinates, use `$queryRawUnsafe`, return a raw error to a client, or add a route without declaring how it is authenticated.

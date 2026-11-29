# ADR 0002: API architecture

Status: accepted (2026-11-29)

## Decision

Express 5 + TypeScript (strict) with a layered, ports-and-adapters structure:
`routes -> controller -> service -> repository`, dependencies pointing inward only, enforced by ESLint rules (a service must not import `express`, a controller must not import a repository or the database client, a repository must not import HTTP).

- `app.ts` builds the app with no side effects; `container.ts` is the only composition root; `main.ts` only boots and shuts down.
- Every external dependency (database, clock, id generator, token verifiers, storage, email) is an interface, so tests use fakes.
- Errors are a closed hierarchy (`AppError`) converted to RFC 9457 problem responses in exactly one place; anything else is a bug and becomes a generic 500 that is logged but never described to the client.
- Configuration is validated once at boot with Zod and the process refuses to start on any problem; error messages name settings, never values.
- Contracts (Zod) live in `packages/contracts` and are used for validation on the server and typing on every client.
- Logging is structured (pino) with path-based redaction for credentials, emails and coordinates; query strings are never logged.

## Consequences

More files than a single `routes.ts`, in exchange for code that is testable in isolation and where a security review can read one layer at a time.

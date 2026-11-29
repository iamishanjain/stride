# ADR 0004: Argon2id for passwords

Status: accepted (2026-11-29), implemented in Phase 1 (`platform/security/password-hasher.ts`; production refuses less than 19 MiB / 2 iterations)

Argon2id via the `argon2` package, memory 64 MiB, 3 iterations, parallelism 1, 16-byte salt, with a secret pepper applied by HMAC-SHA-256 before hashing (the pepper lives in the secret manager, never in the database). Parameters are stored inside each hash and upgraded transparently at the next successful login. Hashing runs behind a small concurrency limit so login cannot be used to exhaust memory. bcrypt is not used. Details: `docs/backend-plan.md`, section 8.2.

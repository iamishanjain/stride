# ADR 0001: Monorepo layout

Status: accepted (2026-11-29)

## Context

One person works across a mobile app, an API, two web apps and shared code. Jumping between repositories slows everything and lets contracts drift.

## Decision

One repository with npm workspaces and Turborepo: `apps/` for things that run (`mobile`, `api`, later `dashboard` and `admin`), `packages/` for shared code (`contracts`, `config-typescript`, `config-eslint`, later `domain` and `api-client`), `infra/` for local and cloud infrastructure, `docs/` for plans, ADRs and security notes.

The Expo app moved to `apps/mobile` in a purely mechanical step, verified by its full test suite and the web screenshot suite. One fix was needed: Tailwind's `@source` path to `panelui-native` in `global.css`, because dependencies are now hoisted to the repository root.

## Consequences

- `npm run check` validates everything; Turborepo caches unchanged work.
- Workspace packages ship as TypeScript source (no build step) and are bundled into the API by `tsup`.
- Expo resolves workspace dependencies automatically (SDK 52+), so no custom Metro watch folders are needed.
- Other package managers (pnpm, bun) are not used: the project already has an npm lockfile and Expo works best with hoisted installs.

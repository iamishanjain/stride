# Stride on Cloudflare: free-tier, automated, industry-grade deployment plan

Status: plan only. Nothing in this document has been implemented or applied.
Facts about Cloudflare limits were checked against Cloudflare/Expo docs on
2026-11-29. Re-verify anything marked **(verify)** before building it, because
the Terraform provider and Workers features change often.

## 1. What can and cannot go on Cloudflare

Stride is an Expo SDK 58 / React Native 0.88 app. It is local-first: all data
lives in on-device SQLite (`expo-sqlite`), and there is **no backend** today
(`sync_queue` is a placeholder, auth is "future backend").

| Artifact | Runs on Cloudflare? | Plan |
| --- | --- | --- |
| Web build (`expo export --platform web`, react-native-web) | Yes | Cloudflare Workers Static Assets (this plan) |
| iOS / Android binaries | No, Cloudflare cannot host or sign store builds | Separate track: EAS Build + stores (section 12) |
| Future backend / sync API | Yes, when it exists | Workers + D1 / R2 slot into the same structure (section 13) |

Decisions:

- **Workers Static Assets, not Pages.** Cloudflare now steers new projects to
  Workers; Pages still works but new features (versions, gradual deployments,
  version URLs) land on Workers.
- **Static asset requests are free and unlimited** on the Free plan. Do not
  use `run_worker_first`, or requests start counting against the 100k/day
  Worker quota and 429 once exceeded.
- Free-plan limits that matter: 20,000 files per version, 25 MiB per file,
  100 `_headers` rules, 100 Workers per account.

## 2. Prerequisite changes in the app (blocking)

The web build will not work on a host until these are done. None were made.

1. **Web SQLite.** Expo's docs (SDK 58) say `expo-sqlite` on web needs:
   - `config.resolver.assetExts.push('wasm')` in `metro.config.js`
   - response headers `Cross-Origin-Embedder-Policy: credentialless` and
     `Cross-Origin-Opener-Policy: same-origin` (for SharedArrayBuffer).
   `metro.config.js` currently has neither. In production the headers come
   from the `_headers` file (section 6); in dev from Metro middleware.
2. **Confirm web is a real, working target.** Web-specific code exists
   (`TrackingMap.web.tsx`, Playwright screenshot suite) but several features
   are native-only (map snapshots return null on web, background location
   via `expo-task-manager`). Decide what the web app is: full app, or
   demo / share-viewer. Run `npx expo export --platform web` and open the
   output through `wrangler dev` once to confirm the DB initialises.
3. **Expo web output mode.** No Expo Router is used, so output is a single
   SPA (`dist/index.html` + `dist/_expo/static/...`). SPA fallback is set in
   the Worker config (below).
4. **HTTPS is mandatory** for geolocation on web. Cloudflare provides it.
5. Placeholder identifiers (`com.anonymous.stride`) must be replaced before
   any native release (section 12).

## 3. Target architecture

```
GitHub (master / PRs / tags)
   │  GitHub Actions (OIDC-less; scoped CF API token in GH Environments)
   ├── terraform  ─────────►  Cloudflare account: Worker shells, DNS/custom domain,
   │                          Access policies, R2 state bucket, analytics
   └── wrangler   ─────────►  Worker VERSIONS + DEPLOYMENTS (the actual releases)

Users ─► [custom domain or *.workers.dev] ─► Worker "stride-prod"
                                              └─ static assets (dist/), _headers, SPA fallback
```

**Ownership split (important):** Terraform owns *things that exist*
(Workers, domains, Access, buckets). CI/wrangler owns *what is running*
(versions and traffic percentages). Terraform never uploads code, so it never
fights the pipeline over drift, and the Cloudflare v5 provider's known rough
edges around `workers_script` (secret/migration churn) are avoided.

## 4. Environments and "deployment slots"

Cloudflare has no Azure-style swap slots. The equivalents, all available on
Free, are:

| Slot concept | Cloudflare mechanism | Use |
| --- | --- | --- |
| Dev | Worker `stride-dev`, auto-deployed from `develop`/branches | Integration sandbox |
| Per-PR preview | Version URL with alias: `wrangler versions upload --preview-alias pr-123` -> `pr-123-stride-staging.<subdomain>.workers.dev` | Reviewable PR environments, torn down with the version |
| Staging slot | Worker `stride-staging` (own URL/domain), mirror of prod config | Pre-prod validation, gated by Access |
| Production | Worker `stride-prod` | Live |
| "Warm slot" before swap | Upload a version, deploy at **0%**, test via `Cloudflare-Workers-Version-Overrides` header or its version URL, then raise traffic | Blue/green equivalent |

Rollback is a pointer move: `wrangler rollback <version-id>` (any of the 100
most recent versions, effectively instant, no rebuild).

Free-plan note: version URLs are public unless protected by Cloudflare Access
(Access is free up to 50 users). Protect staging and PR previews with it.

## 5. Release strategies

Pick by risk; the pipeline supports all three.

1. **Atomic promote (default, zero custom-domain cost).**
   Upload version -> deploy 0% -> smoke test via version URL -> deploy 100%.
   Rollback: one command.
2. **Canary / gradual (needs a custom domain; ~US$10/yr).**
   10% -> 50% -> 100% with a health gate between steps (max two versions per
   deployment). Requires **version affinity**: set
   `Cloudflare-Workers-Version-Key` with a zone Transform Rule (free) keyed on
   a cookie/IP hash. Transform Rules do not work on `*.workers.dev`, so
   without a domain use strategy 1.
3. **Dark launch / feature flags.** Ship code dark and toggle features in-app
   (a small flag file in `dist/` or a KV-backed endpoint later). Decouples
   deploy from release.

**Asset skew risk (real, specific to SPAs):** assets are per version. During
a gradual rollout or just after a flip, a tab holding `index.html` from v1 may
request a hashed bundle that only v2 (or only v1) serves, and the SPA fallback
would return `index.html` for it. Mitigations, in order of preference:
(a) version affinity for canaries; (b) a client-side handler that does a
single hard reload on chunk/bundle load failure; (c) keep deploys infrequent
and atomic. Expo web emits mostly one main bundle, so exposure is small.

## 6. Worker configuration (sketch)

`wrangler.jsonc` stays minimal; no bindings are managed here so Terraform has
nothing to disagree with.

```jsonc
{
  "name": "stride-prod",
  "compatibility_date": "2026-11-01",
  "assets": {
    "directory": "./dist",
    "not_found_handling": "single-page-application"
  },
  "workers_dev": true,
  "preview_urls": true,
  "env": {
    "staging": { "name": "stride-staging" },
    "dev":     { "name": "stride-dev" }
  }
}
```

`public/_headers` (copied into `dist/` by the build; max 100 rules; applies
only to static responses):

```
/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: credentialless
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(self), camera=(self)
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Content-Security-Policy: default-src 'self'; img-src 'self' data: blob: https:; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' https:

/_expo/static/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable

/index.html
  ! Cache-Control
  Cache-Control: no-cache
```

The CSP must be tuned against the real app (map tiles, fonts) in staging
before enforcing; start in `Content-Security-Policy-Report-Only`.
Repeated headers are comma-joined, so use `! Header` detach before re-setting
`Cache-Control`.

## 7. Terraform (IaC) design

Layout:

```
infra/
  terraform/
    modules/web-app/        # worker shell + domain + access + analytics
    envs/dev|staging|prod/  # tiny roots calling the module (separate state each)
    bootstrap/              # one-time: R2 state bucket (applied manually once)
```

Provider: `cloudflare/cloudflare` v5.x, version pinned **(verify the current
version and that `cloudflare_worker` / `cloudflare_workers_custom_domain`
names match before writing code; v5 renamed several resources)**.

What Terraform manages:

- `cloudflare_worker` shell per environment (name only; no code).
- Custom domain / DNS records, if a domain is added (`stride.<domain>`,
  `staging.<domain>`).
- Transform Rule that injects `Cloudflare-Workers-Version-Key` (canary affinity).
- Zero Trust Access application + policy for staging and previews (your email
  / GitHub org only).
- Cloudflare Web Analytics site (free, cookieless).
- Optional: WAF rate-limit/custom rules available on Free (a handful).
- API tokens are *not* created by Terraform (bootstrapping problem; see
  section 10).

Remote state: R2 bucket via the S3-compatible backend, with locking via
`use_lockfile`. **R2 requires a payment method on file even for the free
allowance (verify).** If you will not add a card, use HCP Terraform free tier
for state instead; the module layout is identical.

Pipeline for infra: `terraform fmt/validate/tflint/checkov` -> `plan` posted
on the PR -> `apply` on merge behind the `infra-prod` GitHub Environment
approval -> nightly `plan -detailed-exitcode` for drift detection that opens
an issue.

## 8. CI/CD pipeline (GitHub Actions)

Repo: `iamishanjain/stride`. Workflows:

**`ci.yml` (every PR)**
1. `npm ci` (cache), `npx expo lint`, `npm run typecheck`, `npm test`.
2. `npx expo export --platform web` -> upload `dist` as artifact (build once,
   promote the same artifact everywhere: no rebuilds between environments).
3. `wrangler versions upload --env staging --preview-alias pr-<N>`; comment
   the URL on the PR.
4. Playwright smoke + screenshot checks against the preview URL (adapt
   `tests/ui-screenshots.spec.ts`; Access service token lets CI through).
5. Security: `npm audit --omit=dev`, gitleaks, Dependabot, CodeQL.

**`deploy.yml` (push to `master`)**
1. Reuse the build artifact; deploy to `stride-staging` at 100%.
2. Smoke + e2e against staging; Lighthouse CI budget.
3. Create a draft release with changelog (release-please or conventional
   commits).

**`release.yml` (tag `v*` or manual `workflow_dispatch`, Environment
`production` with required reviewers)**
1. Upload version to `stride-prod`, deploy at 0%.
2. Smoke test through the version-override header / version URL.
3. Strategy input: `atomic` | `canary`. Canary steps 10% -> 50% -> 100% with a
   synthetic health probe and a wait between steps; any failure runs
   `wrangler rollback` and fails the job.
4. Tag the git SHA, publish release notes.

**`rollback.yml` (manual)**: input = version id (default previous), runs
`wrangler rollback` and re-runs the smoke test.

**`terraform.yml`**: as in section 7.

**`synthetic.yml` (cron every 15 min)**: hits prod, checks 200, headers
(COOP/COEP present), and bundle hash; opens an issue on failure. (Cloudflare
Health Checks/Alerts for this are paid, so GitHub cron is the free substitute.)

Note: required-reviewer approvals on GitHub Environments are free for public
repos; on private repos they need a paid GitHub plan. If the repo is private
on a free plan, the gate becomes `workflow_dispatch` plus branch protection.

## 9. Observability and operations (free tier)

- Workers Observability / `wrangler tail` for Worker logs (little to see for a
  static-only Worker).
- Cloudflare Web Analytics for traffic and Core Web Vitals.
- Client errors: Sentry free tier (optional) with source maps uploaded in the
  release job and stripped from `dist`.
- Runbooks in `docs/runbooks/`: rollback, failed canary, expired token, Access
  lockout, Terraform state recovery.
- SLOs to track: availability from synthetic checks, p75 LCP, deploy
  frequency, change-failure rate, time to rollback.

## 10. Secrets and access

- GitHub Environments (`staging`, `production`, `infra-prod`) hold secrets;
  production secrets are not visible to PR workflows from forks.
- Cloudflare API tokens, least privilege, one per purpose:
  - *deploy*: Workers Scripts Edit (account-scoped) only.
  - *terraform*: Workers, DNS (zone), Access, R2, Analytics; nothing broader.
  - *ci-access*: Access service token for e2e through Access-protected URLs.
- GitHub -> Cloudflare has no OIDC federation, so tokens are long-lived
  secrets: rotate every 90 days (calendar reminder + issue) and scope tightly.
- Pin Actions by commit SHA; `permissions:` minimal per job.
- Branch protection on `master`: required checks, linear history, no force-push.

## 11. Cost guardrails (target: US$0)

| Item | Cost | Notes |
| --- | --- | --- |
| Workers static hosting, versions, version URLs, gradual deploys | Free | Static asset requests unlimited |
| Cloudflare Access (<=50 users), Web Analytics, Transform Rules | Free | |
| `*.workers.dev` hostname | Free | No Transform Rules, so no canary affinity |
| Custom domain | ~US$10/yr | Only paid item; needed for canary + branded URL |
| R2 Terraform state | Free allowance | Needs a card on file (verify); HCP Terraform is the no-card alternative |
| GitHub Actions | Free | 2,000 min/mo private, unlimited public |

Guardrails: never enable `run_worker_first`; keep a billing notification and
a monthly check of Workers request counts; no paid add-ons in Terraform.

## 12. Native apps (outside Cloudflare)

Cloudflare cannot build or distribute store binaries. Recommended parallel
track so releases stay coordinated:

- EAS Build / Submit / Update with its free tier (limited monthly builds,
  verify current quota), triggered from `release.yml` on the same tag.
- Channels mirror environments: `staging` -> `production`; OTA updates via EAS
  Update with the same canary/rollback ideas (rollout percentage).
- Needs: Expo account, Apple Developer (US$99/yr, not free) and Google Play
  (US$25 once) for store distribution, and a real bundle id replacing
  `com.anonymous.stride`. Android APKs for internal testing are free via EAS
  internal distribution.

## 13. Future backend slot-in

When sync/auth arrives (see `docs/authentication-database-design.md`), add a
Worker API + D1 (SQLite-compatible; free allowance) or Postgres via Hyperdrive,
and R2 for media. Terraform adds the resources; D1 migrations run from CI with
a staging-first, backup-before-migrate rule. Preview Workers bind to separate
D1 databases per environment.

## 14. Phased delivery

| Phase | Work | Outcome |
| --- | --- | --- |
| 0 | Verify web build works; add wasm + COOP/COEP; decide web scope | Green local `wrangler dev` |
| 1 | `wrangler.jsonc`, `_headers`, manual deploy to `stride-staging` on `workers.dev` | First live URL |
| 2 | `ci.yml` with PR preview versions + Playwright smoke | Reviewable PR environments |
| 3 | Terraform bootstrap + modules (Workers, Access, analytics); remote state | Reproducible infra |
| 4 | `deploy.yml` / `release.yml` atomic strategy, rollback workflow, synthetic checks | Gated, reversible prod |
| 5 | Custom domain, Transform Rule affinity, canary strategy | Gradual rollouts |
| 6 | Hardening: CSP enforce, drift detection, runbooks, token rotation | Industry-grade posture |
| 7 | EAS track for native, shared release tag | Coordinated web + native |

## 15. What I need from you

**Accounts / decisions**
1. A Cloudflare account (free) and its **Account ID**.
2. Do you want a **custom domain** (~US$10/yr)? If not, canary percentages are
   off the table and the plan uses atomic promote on `workers.dev`. If yes,
   the domain (and whether it is already on Cloudflare DNS).
3. Willingness to add a **payment method** to Cloudflare for R2 state, or
   choose HCP Terraform instead.
4. Is `iamishanjain/stride` **public or private**, and is it on a paid GitHub
   plan? (Decides whether approval gates are available.)
5. What the **web app is for**: full app, or demo/share viewer? (Scope of
   Phase 0.)
6. Whether to include the **native/EAS track** now, and your Expo account.

**Things only you can do (I will not do these for you)**
- Create the Cloudflare API tokens described in section 10 and store them as
  GitHub Environment secrets (I will provide exact permission lists and a
  checklist). Never paste tokens into chat.
- Enable GitHub Environments / branch protection and add required reviewers.
- Approve any account-level change (domain purchase, Access setup, billing).
- Complete any Apple/Google developer enrolments.

**Information**
- Approver emails for the Access policy; preferred Worker names/subdomain.
- Target browsers and any third-party hosts the web app calls (map tiles,
  fonts) for the CSP.

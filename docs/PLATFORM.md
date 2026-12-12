# Vinify — master platform brief

Read this file before you change anything. It is the short, current picture of the platform for
any developer or agent. Details live in the linked docs; this file tells you what is true now,
what you must not break, and how to check your work.

Last updated: 2026-12-12 · Branch of record: `main`

---

## 1. What Vinify is

Vinify sells vehicle history reports and decodes VINs. The free decoder is live and uses NHTSA
vPIC. Paid history reports need a licensed supplier; none is contracted yet, so paid reports are
switched off by design.

Stack: Next.js 15 App Router · React 19 · TypeScript · Tailwind CSS v4 · PostgreSQL via Prisma 6 ·
Stripe · Resend (email) · Vercel.

Production: https://vinify-nine.vercel.app (Vercel project `vinify`). Repository:
`tylperry1/Vinify`. **The repository is public.** Never add secrets to it.

## 2. Current state — what is true

| Area | State |
|---|---|
| Public pages, free VIN decode | Live and working |
| Admin console (`/admin`) | Live; needs a database and a staff account |
| Customer accounts (`/account`, sign-up, reset) | Working; needs a database. Without Resend, links are written to `.local-test/mail.log` |
| Database schema | Complete for phases 4–8; one migration applied |
| Stripe checkout, webhooks | Code exists; `COMMERCE_ENABLED=false`, so checkout stays closed |
| History supplier | Adapter contract and monitoring exist; **no licensed adapter is registered** |
| Search indexing | Off until `VINIFY_INDEXABLE=true` |
| PDF download, recurring billing, dealer accounts | Not built |

The one migration is `prisma/migrations/202611050001_admin_platform`. If you change
`prisma/schema.prisma`, add a new migration; never edit the applied one.

## 3. Source of truth, in order

1. `prisma/schema.prisma` — data model and enums.
2. Code in `src/` — what the app actually does.
3. `docs/ADMIN_PLATFORM.md` — how the admin platform, providers, commerce and recovery work.
4. `docs/DEVELOPMENT.md` — local setup, seeding, troubleshooting.
5. `ROADMAP.md` — scope, status tags and launch gates. Use its tags (`VERIFIED`, `IMPLEMENTED`,
   `BLOCKED`, …) and cite evidence when you change a status.
6. `docs/RESEARCH.md` — external findings. Findings are **not** contractual commitments.

When two documents disagree, the code wins, then the roadmap. Fix the stale document in the same
change.

## 4. Commands

```bash
npm ci                              # install from the lockfile
npm run dev:db                      # local PostgreSQL + migrations + Next.js on :3001
npm run db:seed                     # fictional data, idempotent
npm run db:status                   # target, migration state, row counts
npm run db:reset:local              # rebuild the LOCAL database only
npm run db:stop:local               # stop the local PostgreSQL server
npm run dev                         # Next.js alone on :3000 (no database bootstrap)
npm run admin:create                # provision staff, interactive TTY only
npm test                            # Vitest unit tests
npm run lint                        # ESLint
npm run build                       # production build
npm run db:validate                 # prisma validate
npm run brief:check                 # docs/PLATFORM.md still matches the repository
```

Local database extra: `npm install --no-save embedded-postgres` if `node_modules` was reinstalled.
It is deliberately not a dependency.

Setup order for a fresh workspace:

```bash
npm ci && npm install --no-save embedded-postgres && npm run dev:db
# second terminal
npm run db:seed
```

Local staff login from the seed: `dev.admin@vinify.local / Dev-Admin-Local-2026`. Local only.
Seeded customers share the password `Customer-Dev-2026`.

## 5. Hard rules for agents

These are not preferences. Break them and the product makes a false claim or damages production.

1. **Never touch a non-local database.** `npm run db:seed`, `db:reset:local` and `dev:db` call
   `assertLocalDatabase()` and refuse any host that is not `localhost`, `127.0.0.1` or `::1`.
   Do not weaken that check. Do not paste a Neon URL into `.env.local`.
2. **Never commit a secret.** `.env*` is git-ignored except `.env.example`. Do not print key values
   in logs or replies. `API_ENCRYPTION_KEY` must be 32 random bytes, base64.
3. **Never register the sample provider as a licensed adapter.** `src/lib/server/providers.ts`
   holds the allowlist. The sample provider throws in production unless
   `VINIFY_ALLOW_SAMPLE_PROVIDER=true`; leave that off.
4. **Never claim a report section exists without a supplier that provides it.** Every section
   carries one of four coverage states: `reported`, `no_records`, `not_covered`, `unavailable`.
   Do not add a fifth meaning, and do not turn `not_covered` into "clean".
5. **Do not imply CARFAX or NHTSA affiliation.** Do not claim CARFAX-equivalent coverage. NHTSA
   recalls are model-level, not VIN-level, and must stay labelled that way.
6. **Reports describe vehicles, not people (DPPA).** No owner names, addresses or contact details.
7. **Keep the public site working without a database.** Pages that need data must handle a missing
   `DATABASE_URL` honestly, not crash and not invent rows.
8. **Do not invent data.** No placeholder customers, fake metrics or hard-coded numbers in UI.
   Empty states say what is missing.
9. **Do not enable commerce.** `COMMERCE_ENABLED` and `STRIPE_LIVE_MODE` stay false unless the
   owner says otherwise in writing.
10. **Prices are proposals.** `src/lib/pricing.ts` is marked `PROPOSED`. Do not present them as
    final. Keep the warning that Pro is negative per fully-used credit at the documented
    $100/mo + $1/query supplier assumption. That figure is unverified, not a quote.

## 6. Layout

```
src/app/                 Routes (App Router) and route handlers
src/components/          Shared UI, plus components/admin/ for the console
src/lib/                 Pure logic: vin, nhtsa, credits, pricing, account, security, password-policy
src/lib/providers/       History adapter contract + labelled sample provider
src/lib/server/          Server-only: db, auth, reports, billing, stripe, providers, email, metrics, http
prisma/                  schema.prisma + migrations
scripts/dev/             Local database lifecycle and seeding (.mjs)
scripts/create-admin.mjs Interactive staff provisioning
tests/                   Vitest tests
docs/                    This brief, admin runbook, development guide, research
```

Routes of note:

| Path | Purpose |
|---|---|
| `/` `/about` `/faq` `/how-it-works` `/pricing` `/contact` `/data-coverage` | Public pages |
| `/decode` | Free decoder (server proxy to NHTSA) |
| `/sample-report` | Labelled fictional report |
| `/vehicles/[vin]` | Public vehicle page |
| `/legal/privacy` `/legal/terms` `/legal/refunds` | Draft policies, marked not in effect |
| `/login` `/register` `/forgot-password` `/reset-password` `/verify-email` | Auth |
| `/account` `/account/profile` `/account/reports/[id]` | Customer area |
| `/admin` `/admin/[section]` `/admin/customers/[id]` `/admin/orders/[id]` `/admin/account` | Console |
| `/api/decode` `/api/reports` `/api/checkout` `/api/support` `/api/admin/search` | POST handlers |
| `/api/stripe/webhook` | Stripe events, raw-body signature check |

Admin sections are one dynamic route driven by `src/components/admin/nav.ts` (`adminNav`,
`sectionMeta`). Add a section there and a branch in `src/app/admin/(console)/[section]/page.tsx`.
List only sections that render real rows; no dead links.

## 7. Data model (the parts you must not get wrong)

`prisma/schema.prisma` defines these models: `User`, `Account`, `Session`, `VerificationToken`,
`Order`, `Subscription`, `CreditLedger`, `ReportRequest`, `Report`, `SupplierRequest`, `VinSearch`,
`SavedVehicle`, `WebhookEvent`, `SupportTicket`, `AuditLog`, `ApiProvider`, `ApiUsage`, `RateLimit`.
Enums: `Role`, `OrderStatus`, `ProductType`, `SubscriptionStatus`, `LedgerReason`,
`ReportRequestStatus`. Keep both lists complete: `npm run brief:check` fails when this list and the
schema disagree in either direction.

- `User` with `Role`: `CUSTOMER`, `SUPPORT`, `ADMIN`, `SUPER_ADMIN`. `deletedAt` means suspended.
- `CreditLedger` is **append-only**. Balance is always `SUM(delta)`. Never add a balance column.
  - `RESERVE` = −1, `RELEASE` = +1, `CONSUME` = 0 (it only closes the reservation).
  - Every row has a unique `idempotencyKey`, so retries cannot double-charge.
- `ReportRequest` → `Report` → `SupplierRequest` → `ApiUsage`. `ReportRequest.idempotencyKey` is
  `${userId}:${key}`.
- `Report` stores a `NormalizedReport` JSON payload, `sourceAsOf` (supplier) separate from
  `generatedAt` (Vinify), and a human `publicId` such as `VNF-…`.
- `WebhookEvent` is keyed by the Stripe event id, so webhook processing is idempotent.
- `Session` holds a SHA-256 hash of the cookie token, not the token.

Read `src/lib/credits.ts` for the pure ledger rules and `src/lib/server/reports.ts` for the
reserve → supplier call → consume/release transaction. The supplier call is claimed by an atomic
`updateMany`, so two concurrent requests cannot both call the paid API.

## 8. Server conventions

- Files under `src/lib/server/` start with `import "server-only"`. Keep server code out of client
  components.
- Auth: `currentUser()`, `requireUser()`, `requireAdmin()`, `requireAdmin(true)` for Super Admin.
  Sessions last 8 hours absolute. `createSession()` is the only place that sets the cookie.
- Mutations go through Server Actions in a nearby `actions.ts`. Console tables render on the
  server; only the command palette calls `/api/admin/search`.
- Request handlers: check `sameOrigin()` for browser POSTs, read bodies with `readJson()` (8 KB cap),
  return explicit status codes. `/api/admin/search` returns 401 when signed out.
- Passwords: `hashPassword` / `verifyPassword` (scrypt, 14–256 chars). Never log a password.
- Rate limits: `rateLimit(key, max, windowMs)` writes a `RateLimit` row.
- Secrets at rest: `encryptSecret` / `decryptSecret` (AES-256-GCM, provider id as AAD).
- The actions in `src/app/admin/(console)/actions.ts` and `src/app/admin/(console)/account/actions.ts`
  write an `AuditLog` row for every change.
- Error copy must be honest: "your credit was returned" only when the ledger row exists.

## 9. Environment variables

From `.env.example` (copy to `.env.local`; production values live in Vercel):

| Name | Use |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Canonical origin; also the CSRF origin check |
| `VINIFY_INDEXABLE` | `true` allows indexing. Default off |
| `DATABASE_URL` | PostgreSQL. Local or preview only outside production |
| `API_ENCRYPTION_KEY` | 32 bytes base64; encrypts supplier credentials |
| `COMMERCE_ENABLED` | `false` unless a licensed adapter is enabled and Stripe matches |
| `STRIPE_LIVE_MODE` | `false` in preview and development |
| `STRIPE_SECRET_KEY` `STRIPE_WEBHOOK_SECRET` | Stripe test keys while commerce is off |
| `RESEND_API_KEY` `EMAIL_FROM` | Email delivery; without them dev writes `.local-test/mail.log` |
| `HISTORY_PROVIDER` | Adapter id; must exist in the allowlist |
| `HISTORY_PROVIDER_API_KEY` | Supplier key fallback when no encrypted secret is stored |
| `VINIFY_ALLOW_SAMPLE_PROVIDER` | Stays `false` |
| `TEST_DATABASE_URL` | Only for `tests/database.test.ts`; use a disposable empty database |

## 10. Common tasks

**Add a public page.** Create `src/app/<path>/page.tsx`, export `metadata`, use `PageShell` and the
existing tokens. Add the path to the `ROUTES` list in `src/app/sitemap.ts` if it should be indexed.

**Add an admin section.** Add the item to `adminNav` and `sectionMeta` in
`src/components/admin/nav.ts`, then a branch in `src/app/admin/(console)/[section]/page.tsx`.
Use `requireAdmin(true)` for Super Admin data. Add an `AuditLog` row for every mutation.

**Add a history provider.** Implement `HistoryProvider` from `src/lib/providers/types.ts`, register
the factory in the `licensedAdapters` map in `src/lib/server/providers.ts`, set
`HISTORY_PROVIDER`, then test against the supplier sandbox. Confirm written resale and retention
rights first. Map every section to a coverage state and keep `sourceAsOf` real.

**Change the schema.** Edit `prisma/schema.prisma`, run `npx prisma migrate dev --name <name>`
against the local database, commit the generated migration, then `npm run db:validate`.

**Add a test.** Put it in `tests/*.test.ts`. Pure logic tests need no database. Tests that need a
database read `TEST_DATABASE_URL` and are skipped otherwise. Never point them at production.

## 11. Verification

Run the smallest check that covers the change:

```bash
npm test                 # unit tests
npm run lint             # style and hook rules
npm run build            # typecheck + production build
```

Evidence keys used by the roadmap: **T** = `npm test`, **B** = `npm run build`, **QA** = Playwright
flows at 1280px and 375px. Do not move a roadmap item to `VERIFIED` without one of these.

`npm run brief:check` fails when this brief names a path, script, environment variable, route,
admin section, coverage state, Prisma model, Prisma field or migration that no longer exists. It
also fails when a model, enum or migration exists but the brief does not list it. Run it after a
structural change. CI runs it on every pull request and every push to `main`
(`.github/workflows/brief-check.yml`). Branch protection on `main` requires that check (context
`docs/PLATFORM.md matches the code`) and requires a pull request; admin bypass is off, so a direct
push is refused with `GH006`. Do not rename the job in the workflow without updating the required
check. To land a change: push a branch, open a pull request, wait for the check, then merge.

A local database is only needed for the admin console, accounts and commerce paths. Public pages
and `/decode` must still work with no database at all — check that if you touch them.

## 12. Known gaps — do not silently "fix" by inventing

- No licensed history supplier, so paid reports and report caching are blocked at Gate A. The
  schema has `Report.pdfKey`; no PDF generation or download code exists.
- Public copy on `/`, `/how-it-works` and the plan feature lists in `src/lib/pricing.ts` mentions a
  PDF download. Nothing generates a PDF yet, so that copy is ahead of the code.
- Stripe recurring billing, credit grants, cancellation and plan changes are not built.
- Email delivery is wired but unverified end to end in production.
- No MFA. Limits are database-backed inside the app (`rateLimit`); there is no edge limit. No
  Playwright suite exists in the repository.
- Support tickets are stored and visible in the admin console; no outbound reply path.
- `docs/RESEARCH.md` pricing figures are third-party summaries; treat them as unverified.
- The `govinify` Vercel project is a duplicate of `main` and should be retired.

If a task needs one of these, say it is blocked and name the dependency. Do not fake the outcome.

## 13. Agent checklist before you finish

- [ ] I read this file and the code I am changing.
- [ ] I changed existing files instead of adding parallel ones.
- [ ] I added no dependency the project does not already use.
- [ ] I touched no production database, secret or live Stripe setting.
- [ ] Coverage, honesty and DPPA rules still hold in any new copy.
- [ ] `npm test` / `npm run lint` / `npm run build` pass for what I changed.
- [ ] I updated `ROADMAP.md` (with a tag and evidence) or this file if the facts changed.
- [ ] I can name what I verified and what I could not.

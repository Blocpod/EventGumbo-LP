# Event Gumbo

**Everything your event needs. In the mix.**

An event-services marketplace with public discovery and private planner and provider workspaces. Built by Blocpod.

## Run

Use **Node.js 24.22.3 or a newer patched Node 24 release**.

```sh
npm start
```

Open `http://127.0.0.1:3000` for the landing page, or `http://127.0.0.1:3000/app` for the application. No npm runtime packages, payment credentials, or external database service are required.

Create a planner account to organize an event. Create a separate professional account to publish a service and receive requests. No default account or shared demo password is provided. Eight clearly labeled fictional profiles illustrate public discovery in development; they cannot receive booking requests.

The local database persists under `.blocpod/runtime/`. Set `DATA_DIR` to a private persistent directory to use a different location. Keep the database and any exports out of public folders and source control.

## Included

- Public service search with category, city, starting-price filters, sorting, and account-specific shortlists.
- Planner and professional registration, sign-in, and sign-out.
- Events, budgets, persistent checklists, and service requests.
- Public professional service listings and private quote creation or withdrawal.
- Private in-app conversations tied to each service request.
- Quote acceptance, date reservations, provider confirmations, and cancellations.
- Transactional duplicate/conflicting-date protection. One professional account can reserve one event per date in this release.
- Account data downloads and password-confirmed account deletion after active bookings are cancelled.
- A payment-details screen that clearly shows checkout is disconnected and bookings remain unpaid.

Manrope is served locally as a 28 KB Latin variable WOFF with optional display, so no third-party font stylesheet delays rendering. Public static files support gzip and ETag revalidation; API responses remain `no-store`. Discovery renders before session/listing requests finish, and those initial requests run concurrently.

The Liquid Social interface uses coral accents, a rooftop photo hero, translucent search controls, and photographic category cards. Typography uses a plain sans-serif family with 18px body text and card descriptions, 16px controls and form labels, and 14px secondary metadata, expressed in relative units. Phone layouts stack search fields and service cards. The desktop WebP images total approximately 200 KB, with a 36 KB hero variant for smaller screens; generated photos are illustrative category imagery and do not depict verified providers or venues.

## Try the complete journey

1. Register a professional account and publish a service.
2. In a separate browser profile, register a planner account and create an event.
3. Find the published service, save it, and request a quote for the event.
4. Open the provider inbox, reply, and send a quote with a total and expiry.
5. Review and accept the quote as the planner. The date becomes reserved.
6. Confirm the reservation as the provider. Review its unpaid status as the planner.
7. Cancel the booking to release the provider's date.

Messages stay inside the application. Refresh a conversation to retrieve new messages; email, SMS, and push notifications are not configured.

## Stripe boundary

**Stripe is intentionally not connected.** No Stripe account, API key, checkout session, card charge, transfer, or payout is created by this application.

`lib/payments.js` contains a pure Checkout-parameter builder using the stored booking amount, a raw-body test-event signature verifier, and the disconnected-checkout error. They are exercised using synthetic tests. They do not prove a live Stripe integration. Checkout attempts return HTTP 503 and do not change payment state. `PAYMENTS_ENABLED=true` is rejected at startup.

A later payment integration must add hosted session creation, a mounted verified webhook, an idempotent event ledger, payment reconciliation, and the chosen marketplace payout and cancellation policies. Redirecting back from Checkout must never mark a booking paid by itself.

## Configuration and hosting

Copy `.env.example` to `.env` if needed, then run `node --env-file=.env server.js`. Environment files are excluded from Git.

| Variable | Purpose |
| --- | --- |
| `APP_ORIGIN` | Exact browser origin, including development port. All writes require a matching Origin and session CSRF token. |
| `HOST`, `PORT` | Bind address and port. The default binds only to local loopback. |
| `DATA_DIR` | Private persistent SQLite directory. |
| `SEED_DEMO` | Set to `false` to omit fictional examples on a new database. Production defaults to no examples. |
| `NODE_ENV` | `production` requires an HTTPS origin and sets secure session cookies and HSTS. |
| `PAYMENTS_ENABLED` | Must remain `false` in this release. |

This is a persistent Node application. The former Netlify configuration published the repository root as a static site and is removed. Opening `index.html` directly or running only a static file server cannot provide accounts, forms, or bookings.

A Dockerfile is provided for a single Node process behind an HTTPS reverse proxy, with a writable persistent `/data` volume. The image has not been built or deployed as part of the local verification. Never mount a production database in an untrusted test environment.

## Verification

```sh
npm run check
npm test
npm run test:mutation
npm run audit:source
```

The test suite covers ownership and role denials, anonymous access, CSRF/origin enforcement, expired/revoked sessions, malformed input, request privacy, quote expiry/withdrawal, conflicting dates, duplicate acceptance, disconnected checkout, data export/deletion, and static-file isolation. The mutation check deliberately removes one ownership guard in a disposable synthetic copy and confirms the real regression test fails. It never modifies the application under test.

The bounded source audit checks selected source hazards, secret patterns in current files and Git history, and the zero-package npm dependency inventory. It complements manual review and runtime tests; it is not a general-purpose security scanner or a guarantee of no vulnerabilities.

For browser verification, install Python Playwright 1.62.0 and its Chromium runtime, then run:

```sh
python3 tests/browser_flow.py
```

This launches its own isolated application and temporary database, exercises a complete two-account journey, and captures desktop/mobile evidence under the ignored `.blocpod/evidence/` directory. CI is provided for the source, integration, mutation, and browser checks. Required branch protections must still be configured by the repository owner before production release.

## Release status

This is a **locally tested concept application**, not a production-verified marketplace. Stripe remains disconnected. Public launch still requires email verification and account recovery, provider onboarding/moderation, final support and policy ownership, an HTTPS hosting and data-retention plan, backup/restore verification, deployment-specific abuse controls, and review of the exact hosted version.

Node announced additional high-severity fixes for the Node 24 line on or shortly after December 9, 2026. The local build uses 24.22.3, the latest security release found during the December 7 review. Refresh the runtime against the announced release and reassess before public deployment: [Node security announcement](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases).

Review was performed by the implementing agent as a distinct self-review; no independent security assessment or production scan is claimed.

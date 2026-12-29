# Technical Architecture — Money Airport

## 1. Stack Decisions

### Frontend
| Choice | Rationale |
|--------|-----------|
| **React 19 + TypeScript** | Type safety, ecosystem maturity |
| **Vite** | Fast dev server, clean build |
| **TailwindCSS 4** | Utility-first, no CSS files |
| **shadcn/ui + Radix UI** | Accessible, composable primitives (Sheet for drawers, Card for widgets) |
| **TanStack Query v5** | Server state management, caching, optimistic updates |
| **React Router 7** | Nested layouts, search params as URL state |
| **TanStack Virtual** | Infinite/virtual lists for the transaction feed |
| **Recharts** | Charts, sparklines, and stacked bars across Dashboard, Accounts, Cash Flow, Reports, Forecasting |
| **BiomeJS** | Linter + formatter (replaces ESLint + Prettier) |

### Backend
| Choice | Rationale |
|--------|-----------|
| **NestJS** | Structured, decorator-based, great for APIs |
| **BetterAuth** | Modern auth library, session-based, works with any framework |
| **Drizzle ORM** | Type-safe SQL, no magic, great migrations |
| **PostgreSQL 16** | See database decision below |
| **Plaid Node SDK** | Official SDK for bank connections |
| **Stripe Node SDK** | Billing: Customer + Subscription (not Connect) |
| **Anthropic SDK** | Claude Haiku 5.5 picks Categories for store items in Retail Sync, behind `item-categorizer.port.ts` |

### Database Decision: PostgreSQL

**Why PostgreSQL over MongoDB or Datomic:**

| Factor | PostgreSQL | MongoDB | Datomic |
|--------|-----------|---------|---------|
| Financial data integrity | ACID ✅ | Eventual consistency ❌ | ACID ✅ |
| Aggregation queries | Excellent (GROUP BY, window functions) | Aggregation pipeline (verbose) | Datalog (steep learning curve) |
| Time-series queries | Native date functions, partitioning | Acceptable | Excellent (built-in time travel) |
| Ecosystem / NestJS support | First-class (Drizzle, TypeORM, Prisma) | Good (Mongoose) | Minimal (Clojure-first) |
| Operational complexity | Low (managed services everywhere) | Low | High (Datomic Cloud or self-host) |
| Auth library support | BetterAuth native adapter | BetterAuth adapter | None |
| Learning curve | Already known ✅ | Already known ✅ | Significant (Datalog, Clojure) |

**Verdict:** PostgreSQL is the clear winner. It handles transactions (financial and database), aggregations, and time-series data natively. Drizzle ORM gives type-safe queries with zero runtime overhead. A single Postgres instance handles both app data and auth.

> Datomic's immutable history is compelling for audit trails, but PostgreSQL achieves the same with a simple `audit_log` table and triggers — without the operational overhead or Clojure dependency.

---

## 2. System Architecture

```
┌─────────────────────────────────────────────────────┐
│                     Frontend                         │
│  React + React Router + TanStack Query               │
│  shadcn/ui (Card, Sheet) + TailwindCSS + Recharts    │
│  Port: 5173 (dev)                                    │
└──────────────────────┬──────────────────────────────┘
                       │ HTTP (REST JSON)
                       ▼
┌─────────────────────────────────────────────────────┐
│                     Backend                          │
│  NestJS                                              │
│  ├── AuthModule (BetterAuth)                         │
│  ├── PlaidModule (Plaid SDK + webhooks)              │
│  ├── PluggyModule (Brazilian banks, read only)       │
│  ├── AccountsModule (net worth, snapshots, manual)   │
│  ├── TransactionsModule                              │
│  ├── CategoriesModule                                │
│  ├── BudgetsModule                                   │
│  ├── RecurringModule                                 │
│  ├── GoalsModule                                     │
│  ├── DashboardModule (widget aggregates)             │
│  ├── ForecastModule                                  │
│  ├── ReportsModule                                   │
│  ├── BillingModule (Stripe Customer + Subscription)  │
│  └── FxModule (daily rates store)                    │
│  Port: 3000                                          │
└──────────────────────┬──────────────────────────────┘
                       │ Drizzle ORM
                       ▼
┌─────────────────────────────────────────────────────┐
│              PostgreSQL 16                           │
│  ├── auth schema (BetterAuth tables)                 │
│  ├── public schema (app tables)                      │
│  └── Extensions: uuid-ossp, pg_trgm                  │
└─────────────────────────────────────────────────────┘
                       ▲
                       │ Webhooks
┌──────────────────────┴──────────────────────────────┐
│                   Plaid API                          │
│  Link Token → Access Token → Transactions            │
└─────────────────────────────────────────────────────┘
                       ▲
                       │ Webhooks
┌──────────────────────┴──────────────────────────────┐
│                   Stripe API                         │
│  Customer + Subscription (Free / $0 Price)           │
└─────────────────────────────────────────────────────┘
```

The UI is a widget/list/chart shell. The backend does not model spreadsheets. List screens consume cursor-paginated feeds; dashboard and account charts consume pre-aggregated series (daily snapshots, category rollups).

---

## 3. Authentication Flow

```
1. User → POST /api/auth/signup (email, password)
2. BetterAuth creates user + session → sets HTTP-only cookie
3. BillingModule tries to create Stripe Customer + $0 Subscription (retry later if Stripe is down — never block login)
4. All subsequent requests include cookie → BetterAuth middleware validates
5. Plaid Link: Frontend gets link_token from backend → user completes Link →
   frontend sends public_token → backend exchanges for access_token → stored encrypted
```

---

## 4. Plaid Integration Flow

```
Connect Account:
1. POST /api/plaid/create-link-token → { link_token }
   products: [transactions]; optional_products: [liabilities]
   (Link never fails when an institution lacks Liabilities)
2. Frontend opens Plaid Link with token
3. User authenticates with bank
4. Plaid Link returns public_token + metadata
5. POST /api/plaid/exchange-token → backend exchanges for access_token
6. Backend fetches accounts → stores in DB (including institution logo when available)
7. Backend pulls initial transactions via /transactions/sync (up to 24 months, `days_requested: 730`), writes today's balance snapshot, and rebuilds estimated past snapshots (see Ongoing Sync step 4)

Ongoing Sync:
1. Plaid webhook hits POST /api/plaid/webhook. The raw body is kept and the `Plaid-Verification`
   JWT is checked (ES256 key from /webhook_verification_key/get, `iat` under 5 minutes,
   `request_body_sha256` matches the body). Unverified requests get 400.
2. Backend calls /transactions/sync with cursor
3. New/modified/removed transactions upserted/deleted
4. Current balances updated; a daily row is upserted into account_balance_snapshot. For cash and
   credit BankAccounts, estimated rows (`is_estimated`) are rebuilt for every day from the day before
   the earliest posted, non-manual transaction up to the earliest synced snapshot, walking back from
   that snapshot through the transactions. Pending transactions are ignored. Investment and loan
   BankAccounts get no estimates.
5. If the item has Liabilities: /liabilities/get → upsert card_statement (latest Statement),
   Card terms (APR, limit) and loan_terms (principal, rate, term, next payment),
   skipping any field in bank_account.overridden_fields
6. Post-sync jobs (`AfterSyncService`, shared with Pluggy): Transfer pairing, estimated balances,
   Fund interest split, One-off matching, Retail Sync matching
7. Manual: POST /api/plaid/sync/:itemId (or "Refresh all") triggers the same flow
```

### Pluggy (Brazilian banks)

The User authorizes each bank at Pluggy Passport, which is free for reading your own data, and pastes its Item ID. Passport cannot list Item IDs, and every connection is called "MeuPluggy", so the User types the bank's name too.

```
Connect:
1. POST /api/pluggy/find { itemId, credentials? } → signs in (POST /auth), reads /items/:id and
   /accounts, and returns the accounts not added yet. Saves nothing.
2. POST /api/pluggy/connections { itemId, bankName, accountIds, credentials? } → reads again, then
   saves the credentials (secret encrypted), the connection, and the chosen accounts.
3. Reads the accounts' Transactions (below). If that fails, the accounts stay and the next refresh
   tries again.

Refresh ("Refresh all" calls Plaid and Pluggy side by side):
1. POST /api/pluggy/sync-all signs in once and goes through every active connection.
2. Accounts already added are updated; skipped ones stay out. A failure is stored as the
   connection's error code and does not stop the next bank.
   Investments are one more account per currency (`pluggy-investments.ts`): GET /v2/investments, net
   of taxes, plus the caixinhas that /accounts lists as reserved balances. Money reported in two
   places counts once. If they can't be read, the last balance stays and the rest goes on.
3. Each card's closed bills become Statements and Card terms (`PluggyCardBillsService`), through the
   same writes as Plaid Liabilities. A failure here is logged and the rest goes on.
4. Transactions, below.

Transactions, for each account (`PluggyTransactionsService`):
1. GET /v2/transactions, following `next` to the last page: all of them the first time, then the
   last 60 days plus 3. A page that fails discards the whole read.
2. `pluggy-incoming.ts` maps each row: sign from `type`, date in Brasília time, documents and
   account numbers cut from the text, and `bank_mark` for transfers, bills, and interest. Rows
   dated in the future wait for their date.
3. `pluggy-changes.ts` compares the read with what is stored. A new id with the amount of a row
   that disappeared, within 3 days, is the same Transaction. Other rows of the last 60 days that
   the bank no longer returns are removed.
4. `TransactionIngestService` saves it in one DB transaction, the same way as Plaid's.
5. After every account: the post-sync jobs. Past balances are estimated for checking and savings
   only, because a card's balance holds parcelas not billed yet.

Check on open (the server sleeps, so nothing runs on a schedule):
1. The app shell calls POST /api/pluggy/check. The server claims the active connections it last
   checked over 6 hours ago, in one UPDATE, so two tabs run one check. The page never waits for it.
2. Those are refreshed as above. When any was, the client refetches the ledger. A failure shows no
   toast; the account says so.

Renewal (an authorization ends after about a year, and the new one can have a new Item ID):
1. POST /api/pluggy/connections/:id/renew { itemId, choices? } reads the new Item ID and matches its
   accounts to the stored ones by type, currency, and last 4 (`account-matching.ts`). If two could
   match, it saves nothing and answers with questions for the User.
2. The connection and accounts take the new Pluggy ids, and the rows stay the same.
3. The next read finds the old Transactions under new ids, as in step 3 of Transactions.
```

A bank whose access ended is not read, so an empty answer never removes history.

`PluggyTransport` is the port: one HTTP call, real or fake (`PLUGGY_FAKE=1`). `pluggy-answers.ts` keeps only the fields the app uses, so the CPF, the owner's name, and full account numbers never go past it. Logs carry Pluggy's error code only. The app never calls a payment endpoint.

Manual accounts (vehicles, property, cash, personal loans) skip both. They are created via `POST /api/accounts` and take User-entered Card terms, Statements, Loan terms, and APY.

**Projection engine:** `ProjectionService` (ForecastModule) runs the day-by-day plan (PRD F12.14–F12.19) in memory per request from plan rows, One-offs, Card terms, Statements, Loan terms, Funds, and settings. Nothing it computes is stored. Year summary, Month, Debt section, and Debt plan all call it, so they always agree. A year at daily resolution for ~20 accounts is small enough to compute per request; cache per User for 60s keyed on a plan-version counter bumped by any write.

---

## Retail Sync Flow

Why an extension and not a server job: [ADR 0001](adr/0001-retail-sync-extension.md).

1. The Chrome extension (`extension/`, built with WXT) opens the store's order pages in one background tab, about once a day and on **Sync now**. It waits 1.5 seconds between pages and stops at a sign-in page or bot check.
2. It sends batches of up to 100 orders to `POST /api/retail/accounts/:id/orders` with the User's own session cookie. A page with an unknown shape fails the sync, and nothing from it is sent.
3. The server (`server/src/retail/`) saves the batch in one database transaction. After that it fills in item Categories, matches charges to Transactions, and applies the certain ones. A failure in a later step never loses the orders.
4. Matching also runs after a Plaid sync, after a Statement import, and on **Apply all**. It never fails its caller.

A match is certain when the store, amount, currency, and known card digits agree, the Transaction is dated from 1 day before to 5 days after the charge (10 for a refund), and nothing else fits either side.

Amazon gives no totals per shipment. A partial charge is tied to shipments only when one combination of item prices explains it, else the User picks the items.

Applying on its own needs `RETAIL_AUTO_APPLY=1`. Without it, purchases wait for **Apply** or **Apply all**. Refunds of an applied purchase link either way.

### Installing the extension

1. Run `pnpm install && pnpm build:extension`.
2. Open `chrome://extensions`, turn on Developer mode, click **Load unpacked**, and pick `extension/.output/chrome-mv3`. The dot folder is hidden in the macOS file dialog; press Cmd+Shift+. to show it.
3. Sign in to Money Airport in that Chrome, open Transactions → Retail Sync, and click **Connect a store**.

To update it, pull, run `pnpm build:extension` again, click the reload icon on the extension's card, and reload any open Money Airport page. Keep the folder where it is: Chrome loads the extension from there, and moving it drops the connected accounts. Use **Reconnect** in the connect page to pick them up again.

---

## 5. Key Technical Decisions

### State Management
- **Server state:** TanStack Query (all API data)
- **Client state:** React `useState`/`useReducer` for UI state (drawer open, selected filters, widget customize mode)
- **URL state:** React Router `useSearchParams` for filters, date range, selected month/year, account scope
- **No Redux/Zustand** — TanStack Query eliminates the need

### API Design
- REST with consistent conventions (see API_SPEC.md)
- Transaction feed uses **cursor pagination** (`?cursor&limit`), not page numbers
- Dashboard, net worth, cash flow, and reports return **pre-aggregated series** so the client does not recompute charts from raw ledgers
- All monetary values stored as **integers (cents)** in the BankAccount’s ISO currency — displayed in native on rows; KPIs in Base currency
- Dates stored as ISO 8601 strings, displayed in user's timezone

### UI Composition
- **Cards** for widgets and summary KPIs
- **Grouped lists** (by date or account type) with icons — not data grids
- **Right Sheet (drawer)** for create/edit/detail; small Dialog only for confirms
- **Recharts** for area/line/bar/sparkline; CSS progress bars for budget/goals

### Error Handling
- Backend: NestJS exception filters → consistent JSON error shape
- Frontend: TanStack Query `onError` → toast notifications
- Global React error boundary for unrecoverable errors

### Caching Strategy
- TanStack Query `staleTime: 5 * 60 * 1000` (5 min) for transactions, dashboard, cash flow
- `staleTime: 30 * 60 * 1000` (30 min) for categories, accounts, goals, recurring
- Invalidate related keys on mutation (e.g. categorize → transactions + dashboard + budgets + cash-flow)

---

## 6. Deployment (Recommended)

| Component | Service |
|-----------|---------|
| Frontend | Vercel or Cloudflare Pages |
| Backend | Railway, Render, or Fly.io |
| Database | Neon (serverless Postgres) or Supabase Postgres |
| Plaid | Plaid Dashboard (sandbox → production) |
| Stripe | Stripe Dashboard (test → live); Billing, not Connect |
| FX | Frankfurter v2 (`api.frankfurter.dev/v2`) behind `fx/fx-source.port.ts`: Banco Central PTAX for Reais, ECB for the rest. Rates are stored in `fx_rate`, checked again after 6 hours, and fetched once per pair for a whole period. When the source is down, the last rate counts for 14 days |

### Free single-user setup: Neon + Render + Vercel

The browser only talks to the Vercel origin. `client/vercel.json` rewrites `/api/*` to the Render API, so the auth cookie stays first-party (`sameSite: lax` would drop it across domains) and CORS never triggers.

1. **Neon.** Create a project, copy the direct (non-pooled) connection string. From your machine run `DATABASE_URL='<neon url>' pnpm db:push` once, and again after each schema change.
2. **Render.** New → Blueprint, pick this repo. `render.yaml` defines the `the-money-airport` free web service. It builds with `pnpm --filter server build:prod` (`server/scripts/build.ts`), which transpiles file by file: `nest build` loads the Stripe and Plaid typings and needs ~550 MB of heap, more than the free instance's 512 MB. Fill in the env vars:
   - `DATABASE_URL`: the Neon URL.
   - `BETTER_AUTH_URL` and `CLIENT_URL`: the Vercel URL, e.g. `https://money-airport.vercel.app`. An `https://` `BETTER_AUTH_URL` turns on secure cookies.
   - `BETTER_AUTH_SECRET`: `openssl rand -base64 32`. `ENCRYPTION_KEY`: `openssl rand -hex 32`. Never reuse local values.
   - `ALLOWED_EMAILS`: your Google email. Any other address is refused at account creation.
   - `DISABLE_EMAIL_SIGNUP`: `true` (preset). Email is not verified, so open password sign-up would let anyone claim an allowed address before its owner signs in with Google.
   - `PLAID_WEBHOOK_URL`: `https://the-money-airport.onrender.com/api/plaid/webhook`.
   - Plaid, Stripe, and Google keys as needed.
   - `ANTHROPIC_API_KEY`: optional. Without it, store items with no known department wait for the User's Category.
   - `RETAIL_AUTO_APPLY`: leave empty until AI's picks have been checked on real products, then `1`.
3. **Vercel.** Import the repo, Root Directory `client`, framework Vite. Set `VITE_API_URL=/api`. If Render gave the service a different hostname, update the destination in `client/vercel.json`.
4. If Google sign-in is on, add `https://<vercel url>/api/auth/callback/google` as an authorized redirect URI.

Free tier trade-offs: Render sleeps after 15 min idle (first request takes ~30–60 s); Neon suspends compute when idle and wakes in about a second.

---

## 7. Environment Variables

```env
# Backend
DATABASE_URL=postgresql://user:pass@host:5432/money_airport
BETTER_AUTH_SECRET=random-32-char-string
BETTER_AUTH_URL=http://localhost:3000
CLIENT_URL=http://localhost:5173  # origin the browser loads the app from
ALLOWED_EMAILS=you@gmail.com  # optional; only these emails can create accounts
DISABLE_EMAIL_SIGNUP=true  # optional; Google becomes the only sign-up path
PORT=3000  # optional; hosts like Render set it
PLAID_CLIENT_ID=xxx
PLAID_SECRET=xxx
PLAID_ENV=sandbox  # sandbox | production (Plaid retired Development)
PLAID_WEBHOOK_URL=https://api.example.com/api/plaid/webhook  # optional; set on new link tokens
ENCRYPTION_KEY=random-32-char-hex  # for Plaid access tokens and Pluggy secrets
STRIPE_SECRET_KEY=rk_test_xxx  # restricted key preferred over sk_
STRIPE_WEBHOOK_SECRET=whsec_xxx
STRIPE_PRICE_FREE=price_xxx  # $0 recurring Price on Product "Free"
ANTHROPIC_API_KEY=sk-ant-xxx  # optional; Categories for store items
RETAIL_AUTO_APPLY=1  # optional; certain store orders apply without a click

# Frontend
VITE_API_URL=http://localhost:3000/api
```

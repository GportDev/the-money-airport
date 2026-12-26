# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Intended stack, confirmed in `docs/02_ARCHITECTURE.md` (binding):

- Frontend: React 19, TypeScript, Vite, TailwindCSS 4, shadcn/ui + Radix, TanStack Query v5, React Router 7, TanStack Virtual, Recharts, BiomeJS
- Backend: NestJS, BetterAuth, Drizzle ORM, PostgreSQL 16, Plaid Node SDK, Stripe Node SDK
- Deploy (recommended, not yet live): frontend on Vercel or Cloudflare Pages; backend on Railway, Render, or Fly.io; database on Neon or Supabase Postgres

What's in the repo now: a pnpm monorepo. `client` is the Vite/React shell with the PRD routes as placeholders, a left sidebar, and a Free chip. `server` is NestJS with Config, Drizzle, a health endpoint, and local Postgres via Docker on port 5433. BetterAuth, Plaid, and Stripe are not installed yet. Domain language is in `CONTEXT.md`.

## Users

Primary user is the founder, using Money Airport as a daily driver. The founder and the people they share Money with. Several BankAccounts at once: checking, savings, credit cards, investments, loans, vehicles, cash, property. The job is to see where money went and whether the month is on track, in a glance, not by hunting a grid.

A household is one set of books. The User who owns them can add people, mark Transactions to them or leave them Shared, and invite someone to work in the same books with their own login. Members do everything except connect banks and manage people.

## Product Purpose

Money Airport connects bank accounts through Plaid and shows monthly cash flow, transactions, budgets, accounts, goals, recurring bills, reports, and a forward plan — in the User’s Base currency, with FX for other ISO currencies. Success is: open the dashboard and know, in seconds, whether this month is fine.

## Positioning

This is a widget SaaS dashboard, not a spreadsheet and not a budget religion. Neighboring products can copy Plaid and a transaction list. They cannot truthfully claim this shell: cards, grouped lists, and charts; primary create/edit/detail in a right drawer; a persistent left sidebar; no cell grid, no click-to-edit cells, no column-letter headers.

## Operating Context

Used in a desktop browser first (1280px+ two-column widgets and an optional right summary panel). Tablet stacks the right panel. Mobile is an icon rail and a single column.

Daily ritual: connect or refresh banks, scan the dashboard, skim the date-grouped feed, check budget progress, glance at upcoming bills. Charts and progress bars carry status before raw numbers. Search, filters, month/year, and account scope live in the URL.

Bank data arrives via Plaid Link, then webhooks (`/transactions/sync`). Manual BankAccounts exist so net worth can include vehicles, property, and cash. Plaid access tokens are encrypted at rest. Sessions are HTTP-only cookies via BetterAuth (email/password and Google). After signup, BillingModule creates a Stripe Customer and a $0 Subscription without blocking login.

The client and server can run locally (`pnpm dev:client`, `pnpm dev:server`, `pnpm db:up`). Pages are placeholders, not product screens. No logo files and no production data. `docs/` remains the spec. The shipping name is Money Airport.

## Capabilities and Constraints

**V1 ships (from `docs/01_PRD.md`, binding):** auth; Stripe Customer + Free Subscription at $0 (no payment method); Plaid connect/sync/disconnect (history kept) with optional Liabilities (Statements, APR, loan terms) plus manual BankAccounts; FX into Base currency; Dashboard widget grid (Budget, Net Worth, Spending, Transactions, Recurring; Credit Score hidden until a bureau is wired); Accounts with net-worth hero and grouped rows, card Statement periods and Card terms, Loan terms, APY; Transactions as a date-grouped infinite feed; Budget with Fixed / Flexible / Non-Monthly and copy-forward; Reports; Recurring; Goals (save-up / pay-down, progress = associated BankAccount balances, or Funds that share one host account); Investments (balances and allocation, no trading); Forecasting with Month (the default: every in and out of Operating cash with its running balance, actuals through today and plan after; it replaced the Cash Flow page), Year, and Debt tabs: a day-by-day Operating cash projection with a Safety buffer, cards paid on their due dates, One-offs, and a Debt plan that sends Payback to cards and loans in strategy order with spillover, plus loan amortization and extra-payment scenarios; plan vs Actuals.

**Shell (binding):** left sidebar nav in this order: Dashboard, Accounts, Transactions, Reports, Budget, Recurring, Goals, Investments, Forecasting. Footer is profile with a **Free** chip (not Trial). Settings is a gear in the top chrome, not a nav item. Right summary panel on Accounts, Budget, and Goals only. One drawer at a time; it does not cover the left nav.

**Data (binding):** native Money stored as integer cents plus ISO currency; totals in Base currency; cursor-paginated transaction feeds; dashboard/net-worth/cash-flow/reports consume pre-aggregated series (daily snapshots, category rollups), never a client-side rebuild from the raw ledger. Every query is scoped by `user_id`, the Owner of the books. Transfers (paired internal legs) are excluded from spend totals. Pending counts. Hidden BankAccounts are omitted from net worth, Budget scope, and Goals.

**V1 does not ship:** native apps; receipt OCR / retail-sync ingestion (tabs may exist empty); credit bureau if unwired; push/SMS/email bill reminders; invites by email, more permission levels, or planned amounts per person; brokerage trading or tax lots; Advice; AI Assistant; Weekly Recap; budget rollover; paid Stripe Prices or Checkout; payment methods; Stripe Connect; auto-pairing Transfers across currencies; crypto / unofficial currency totals; remittance and tax calculators (Remessa Online / Wise, IOF, pro-labore, INSS, IRRF); spreadsheet or CSV import of history or opening balances; payroll audit; moving money or paying bills (the plan only projects).

**Open:** public launch audience beyond the founder; a later paid Product.

## Brand Commitments

- Shipping name: **Money Airport**. Not CashPilot.
- Product model from the PRD is binding: widget dashboard, right drawers, left sidebar, no spreadsheet chrome.
- PRD visual language, recorded as a constraint rather than a design system: light theme; white cards with soft gray borders and rounded corners; orange as the primary accent (CTAs, active tabs, progress); green = on track / income / positive change; red = over budget / overage.
- No logo, wordmark, or other brand assets are in the repo.

## Evidence on Hand

Specs and sample UI copy (`CONTEXT.md`, `docs/01_PRD.md` through `docs/07_IMPLEMENTATION_GUIDE.md`). Screen specs use placeholder figures (greeting, merchant names, dollar amounts). The client shell exists (`client/src`): sidebar, layout, and a placeholder page for every nav route. There are no testimonials, case studies, press, production screenshots, or real balances. Future work must not invent them.

## Product Principles

1. Glance first. Status is a chart, a bar, or a number on a card, not a row you have to read.
2. One set of books per household. Someone on their own never sees a household control outside Settings; Person controls show up once there are two people.
3. Banks come in through Plaid. Manual BankAccounts fill net worth; they are not a second product.
4. Never ship a spreadsheet. If a screen wants a grid, the screen is wrong.
5. Do not recompute the month from the whole ledger on the client. Feeds paginate; charts read snapshots and rollups.
6. Totals are Base currency. Native amounts stay native. Goal progress is real balances; a Fund is a ledger inside one real account and shows what is Unassigned, never a free-floating envelope.
7. The plan protects the Safety buffer. Payback is what is left above it, never a guess that overdraws checking.

## Accessibility & Inclusion

From the PRD: drawers are keyboard-navigable; controls have ARIA labels; charts have text summaries. Desktop-first, with the breakpoints above. No further standard (WCAG level, etc.) was set.

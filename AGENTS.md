# AGENTS.md

Codebase standards for Money Airport. pnpm workspace with three packages: `client/` (Vite + React 19 SPA), `server/` (NestJS 12 API), and `extension/` (Chrome extension for Retail Sync, WXT). Postgres 16 through Drizzle. Playwright e2e in `e2e/`. **There is no Next.js.**

Read before working: `CONTEXT.md` (glossary, use its terms), `PRODUCT.md`, `DESIGN.md`, and the numbered specs in `docs/` (`02_ARCHITECTURE`, `03_DATABASE`, `04_API_SPEC`, `06_SCREEN_SPECS`, `07_IMPLEMENTATION_GUIDE`).

## Commands

```bash
pnpm db:up          # Postgres in Docker (port 5433)
pnpm db:push        # push Drizzle schema to the local DB
pnpm db:seed-demo   # seed demo data
pnpm dev:server     # NestJS watch, http://localhost:3000/api
pnpm dev:client     # Vite, http://localhost:5173
pnpm dev:extension  # WXT watch build in extension/.output/chrome-mv3-dev
pnpm build:extension # extension for your own Chrome, talks to production
pnpm check          # Biome lint + format check
pnpm typecheck      # tsc in every package
pnpm test           # Playwright e2e (starts server + client, fake Plaid)
```

After every change: `pnpm exec biome check --write <changed files>`. Before handing off: `pnpm check && pnpm typecheck`, plus the Playwright specs that cover the area you touched.

## Agent Behavior

- **Output:** use `/caveman full` for tasks unless told otherwise. Use `/unslop` before answering a question or presenting a plan. Do the task, show the simplest result.
- **Before creating any file:** search for a similar one. Do not duplicate.
- **Before adding any library:** check [Stack](#stack). If it is not listed, stop and ask. Never install speculatively.
- **Follow the nearest similar file.** A new hook in `client/src/hooks/` matches its neighbors; a new server module matches `accounts/`.
- **Surgical changes only.** Never refactor outside the current task's scope. Report anything else you notice instead of fixing it.
- **Never change a type signature without updating all call sites.**
- **Imports:** in `client/`, every internal import uses the `@/` alias (maps to `client/src/`), including siblings and `@/index.css`. No relative paths (`./`, `../`).
- **Performance:** pick the fastest, most reliable solution for the user.
- **UX feedback:** every user interaction shows feedback: a state or color change, or a message for success, error, or progress. Messages are toasts: `toast.success` / `toast.error` / `toast.promise` from `sonner` (see [Client — Feedback](#client--feedback)).
- **After each feature, fix, or refactor:** if you introduced a pattern that deviates from this file, either update this file with the new canonical pattern, or add `// CONVENTION-DEVIATION: <reason>` at the deviation site.

### Security

- Every user-owned row carries `userId`, and every query filters on it. Take it from `@CurrentUser()`, never from client input.
- `AuthGuard` is global (`APP_GUARD`). Only health and webhook routes opt out with `@Public()`.
- Plaid access tokens are encrypted (`server/src/crypto/token-crypto.ts`) before storage. Never log tokens or PII.
- Never log order contents or item titles. Store pages are read only: the extension never submits, buys, or solves a bot check.
- Never read, print, or commit `.env` values (`extension/.env.*` hold only public addresses and are committed). Tests, seeds, and `db:push` run against the local Docker DB only.

## Workflow

Work moves `Linear issue → spec → failing test → code → review → human merge`. Take one step at a time. If a step's input is missing, go back a step; do not fill the gap by guessing.

### Linear issue (required before any change)

Linear is the main record of specs and progress: team Code Airport (`CAP`), project The Money Airport. Every change to the repo has an issue, small fixes included. Questions and read-only investigations need none. Operations are in `docs/agents/issue-tracker.md`.

1. **Find it first.** Open the issue the request names, or search Linear for one. Read its description, comments, parent, sub-issues, and blockers. Never create a duplicate.
2. **Fetch or write the spec.** The issue description is the spec. If it is complete, follow it. If it is missing or incomplete, write it there with the template below. If no issue exists, create one.
3. **Only then implement.** No tests or code until the spec is saved in Linear. If Linear is unreachable, stop and say so; do not work from a spec kept only in chat or in a local file.
4. **Record progress on the issue:**

| When | Update |
| --- | --- |
| Work starts | Status **In Progress** |
| A decision changes the spec | Edit the description, then comment with what changed and why |
| Blocked, or stopping unfinished | Comment with what is done, what is left, and what is needed |
| Pull request opened | Status **In Review**, link the pull request |
| Merged or pushed to `main` | Comment with what shipped, the commit, and the checks run; status **Done** |

Commit subjects end with the issue id: `feat(budget): copy last month (CAP-123)`. Numbered specs in `docs/` still describe the product; update them when the issue's definition of done requires it.

### Spec (plan mode)

Turn the request into a spec another agent can execute without asking, saved as the issue description. Ask about any product decision the request does not settle. Template:

```markdown
## Behavior
What the user can do and sees, including empty, loading, and error states.
## Rules
Business rules, validation limits, user scope.
## Feedback
What changes on screen for each action.
## Test cases
One line per case: given, when, then. Include the other-user case for every endpoint.
## Definition of done
Observable, checkable conditions.
## Out of scope
What this task must not touch.
## Areas
Files or modules expected to change. Note schema changes.
```

Specs describe behavior, not implementation. Name files only under Areas. Split work so each task ships one behavior and fits one pull request.

### Tests

- Write tests from the spec's cases first and confirm they fail because the behavior is missing, not because of a typo or broken fixture.
- E2E specs live in `e2e/*.spec.ts`, use the `test` fixture from `e2e/fixtures.ts` (signs up a fresh user), and test through the UI and public API, not internals.
- Tests stay hermetic: Plaid runs through `FakePlaid` (`PLAID_FAKE=1`). Never call real providers. AI runs through `FakeItemCategorizer` (`ITEM_CATEGORIZER_FAKE=1`), and exchange rates through `FakeFxSource` (`FX_FAKE=1`), which reads the files that `e2e/helpers/fx.ts` writes. Pluggy runs through `FakePluggy` (`PLUGGY_FAKE=1`), which answers from the files that `e2e/helpers/pluggy.ts` writes, in Pluggy's own shape. Rates are shared by every User, so a spec that publishes its own rates uses a pair of currencies no other spec uses. The `extension-*.spec.ts` files load the extension's e2e build in Chromium and serve made-up store pages from localhost (`e2e/helpers/*-pages.ts`).
- Do not edit or delete tests to make them pass. If a test looks wrong, say why.

### Code

Make the tests pass with the smallest clean code, then clean up with tests still green. Do not build beyond the spec. Commits use conventional prefixes: `feat(scope):`, `fix(scope):`, `test(scope):`, `docs(scope):`.

### Review (blocking)

- **Single responsibility:** each function and component has one purpose, statable in one sentence without "and".
- **No god components or functions.** Warning signs: a component that fetches, holds business rules, and renders; nested branches; flag arguments that switch behavior. Look harder at components over ~150 lines and functions over ~40.
- **Composition:** build from small parts with props and `children`, not boolean flags.
- **Open/closed:** new variants extend through `cva`, composition, or a port, not growing conditionals.
- **Large existing files** must not get worse: put new logic in a new focused unit. Do not ask for unrelated refactors.
- Code meets the spec, nothing missing, nothing extra. Queries filter by `userId`. Async errors handled. Every interaction has feedback.

## Stack

Approved libraries only. Adding one requires updating this section and explicit user confirmation.

**Client (`client/`):** React 19, react-router 7 (`createBrowserRouter`), TanStack Query 5, @tanstack/react-virtual, Tailwind v4 (`@tailwindcss/vite`), `radix-ui` (barrel), `@base-ui/react` (Drawer, Dialog, Combobox), class-variance-authority, clsx + tailwind-merge, lucide-react, recharts, react-plaid-link, sonner (toasts), frimousse (emoji picker, `ui/emoji-select.tsx`), better-auth client, Geist fonts via `@fontsource-variable`.

**Server (`server/`):** NestJS 12 (`@nestjs/common`, `core`, `config`, `platform-express`), Express 5, better-auth, drizzle-orm + `postgres`, zod 4, plaid, stripe, cors, rxjs, `@anthropic-ai/sdk` (only in `retail/claude-item-categorizer.ts`).

**Extension (`extension/`):** `wxt` (Manifest V3, Chrome only, auto-imports off). Plain DOM, no React.

**Tooling:** TypeScript 6 (`strict`), Vite 8, Biome 2 (lint + format + import order), Playwright, drizzle-kit, tsx, pnpm workspaces, Docker Compose for Postgres.

**Not used, ask before adding:** a global store (Zustand, Redux), a form library, a second toast or notification library, CSS Modules, an ORM other than Drizzle, `class-validator`.

## Architecture

```
client/src/
  main.tsx, App.tsx     Entry; QueryClientProvider + RouterProvider + <Toaster />
  router.tsx            All routes
  index.css             Tailwind entry + design tokens
  api/                  One file per resource; client.ts `api<T>()` (JSON) and `downloadFile()` (files) are the ONLY fetches
  auth/                 better-auth client, session hooks, route guards
  hooks/                use-*.ts TanStack Query hooks per resource
  components/ui/        Generic primitives (Radix / Base UI wrappers)
  components/[domain]/  Domain UI (accounts, transactions, dashboard, ...)
  components/drawers/   Create / edit / detail drawers
  lib/                  Pure utils (cn, format, constants, invalidate)
  pages/                One component per route
  types/                Client copies of API types

server/src/
  [domain]/             [domain].module.ts, .controller.ts, .service.ts, .types.ts
  db/schema/            One Drizzle table file per entity, re-exported from index.ts
  auth/                 better-auth instance, global AuthGuard, @CurrentUser, @Public
  retail/               Store orders: intake, matching, splitting, item Categories (item-categorizer.port.ts)
  plaid/                plaid.port.ts + real-plaid.ts + fake-plaid.ts
  bank-sync/            Steps that new bank Transactions set off, shared by Plaid and Pluggy
  pluggy/               Brazilian banks: pluggy-transport.port.ts + real-pluggy.ts + fake-pluggy.ts
extension/
  entrypoints/          background, popup, connect page, content script, read-*.ts page readers
  lib/                  Sync, API calls, per-store readers (stores/amazon, stores/glass)
server/scripts/         One-off tsx scripts (seed-demo)
e2e/                    Playwright specs, fixtures, helpers
```

- **Data flow:** component → hook (`hooks/use-*.ts`) → `api/*.ts` → `api<T>()` → Nest controller → service → Drizzle.
- **Business logic:** server services. Client hooks hold query keys, caching, and invalidation only.

## Client — Components

- Generic primitives go in `components/ui/`; domain UI in `components/[domain]/`. Files are kebab-case `.tsx`. **Check `components/ui/` before creating a primitive.**
- **One component per file.** Use folders so bigger components compose from smaller ones. A `ui/` primitive may keep its sub-parts in one file, as `sheet.tsx` does.
- **Radix (`radix-ui` barrel) or Base UI is the base for interactive elements.** No new raw `<dialog>`, `<select>`, or `<input type="checkbox">`.
- Buttons are `<Button>` (`ui/button.tsx`, `asChild` for links) and text fields are `<Input>` (`ui/input.tsx`). No hand-rolled button or input class strings.
- Create, edit, and detail flows use a right drawer (`ui/sheet.tsx`, in `components/drawers/`). A Category or group is the exception: its form is small and opens in a popover next to what was clicked (`categories/category-popover.tsx`). Confirm-only actions use `confirm-dialog.tsx`. Quick, single-purpose actions launched from a list row (splitting a Transaction) use the centered `ui/dialog.tsx` (Base UI Dialog, so Base UI pickers inside it keep working).
- Edit drawers edit in place: a value is shown once, where it is edited (`InlineText`, `InlineNote`, `PropertyList` in `components/ui/`), and each field saves on its own (commit on Enter, blur, or pick; Escape reverts; a failed save reverts with an error toast; no success toast). Create flows keep one explicit submit.
- An amount the User tunes across many rows edits in the row itself, not a drawer (`budget/planned-field.tsx`): formatted money at rest, a plain number selected on focus, same commit rules as above. The rest of the row stays a button beside the field, never around it.
- Dropdowns are the Radix Select: `SelectField` for plain option lists, `SelectTrigger` variants `outline` (forms) and `ghost` (toolbars, card headers). Never a native `<select>`.
- Page filters live in one `Toolbar` (`ui/toolbar.tsx`) under the page header.
- **Named exports only.** No default exports.
- **Props typing:**
  - Simple props: `type Props = { ... }`
  - HTML extension: `interface FooProps extends React.ButtonHTMLAttributes<HTMLButtonElement>`
  - Primitive wrapper: `React.ComponentProps<typeof Primitive.Part>`, plus `& { extraProp?: Type }` for extras
- **Variants:** `cva`, with `VariantProps<typeof variantFn>` exposed in props.
- **Refs:** React 19 passes `ref` as a prop. No `forwardRef`.
- **Copy:** match the language and tone of the nearest screen and `DESIGN.md`.

## Client — Hooks and State

- Hook files are `use-kebab-case.ts` in `client/src/hooks/` (`.tsx` only if they return JSX). Auth hooks stay in `auth/`.
- Query hooks wrap `useQuery` / `useInfiniteQuery` / `useMutation`, call functions from `api/`, and set `staleTime`: 5 min for transactions, dashboard, cash flow, net worth; 30 min for account lists and categories.
- Query keys start with the resource (`["accounts", "net-worth", range]`). Mutations that change balances or transactions call `invalidateLedger` from `lib/invalidate.ts`.
- Pages compose hooks and components. No raw `fetch`, no business rules in pages.
- **Server state:** TanStack Query. Never copy it into other state.
- **URL state:** `useSearchParams` for filters, ranges, tabs, pagination, anything that should survive reload.
- **Local state:** `useState` / `useReducer` for open/close, hover, form drafts.
- **Context** only for dependency injection. Shared UI state is lifted to the nearest parent.
- Show API errors to the user. Never swallow them.

## Client — Feedback

- Toasts come from `sonner`. `<Toaster />` (`components/ui/toaster.tsx`) is mounted once in `App.tsx`; never mount another.
- Call `toast` from `sonner` directly. No wrapper hooks.
- Mutations: `toast.success` on success, `toast.error` with the API message on failure. `api()` throws `ApiError`; its `apiMessage` is the server's message (null when there is none), so fall back to a copy string. Long actions (sync, import) use `toast.promise` for loading, success, and error in one toast.
- Use a toast for results the user would otherwise miss. Inline state (disabled button, spinner, field error) stays the feedback for in-place changes; don't toast what is already visible on screen.
- Toast colors come from tokens in `index.css`. Don't style toasts per call.

## Client — Page states

- Loading: a skeleton shaped like the content (`ui/skeleton.tsx`: `SkeletonGroup` with `label="Loading {page}"`, `SkeletonCard`, `SkeletonRows`). No "Loading…" text on pages.
- Failed query: `ui/query-error.tsx` with the page's message and a **Try again** that calls `refetch()`. Queries retry once by default (`App.tsx`).
- No data: `ui/empty-state.tsx` with one primary CTA.
- Render crashes: the router `errorElement` (`components/route-error.tsx`) shows inside the app shell.
- Slow waits: queries with `placeholderData: keepPreviousData` are wrapped in `useHideSlowPlaceholder` (`hooks/`), so a month or range change slower than `SLOW_FETCH_MS` shows the skeleton instead of the old numbers. The session guards render `AppShellSkeleton` / `AuthCardSkeleton`, never `null`.

## Client — Styling

- Tailwind v4. Tokens live in `client/src/index.css` (`:root` values, mapped by `@theme inline`). The desktop layout starts at the `desk` breakpoint (1000px); use `desk:` and `DESK_QUERY`, not `xl:`.
- Rows inside cards use the `row-hover` utility (inset rounded wash), whole-card clickables use `card-hover`, and hover-revealed row buttons use `row-action`. No full-bleed `hover:bg-*` on rows and no negative-margin hover areas.
- Charts use the presets in `lib/chart.ts` and `ChartTooltip`; never Recharts' default tooltip. Use token classes (`bg-primary`, `text-muted-foreground`, `text-negative`). No hardcoded colors. New tokens go in both blocks.
- Light theme only. Do not add a dark theme (`DESIGN.md`).
- Fonts: Geist (`font-sans`) and Geist Mono (`font-mono`), imported only in `index.css`.
- Class merging: `cn()` from `lib/cn.ts`. No CSS Modules.
- **Keep classes inline on the element.** Never store class strings in consts in TSX files, except `cva` variants. Move a group to `@apply` only when it repeats in 2 or more places that are not one shared component. A component used in many places keeps its classes inline.
- No inline styles unless unavoidable (e.g. dynamic chart colors). Comment why.
- Biome owns formatting: tabs, `lineWidth: 100`, double quotes, sorted imports. Don't format by hand.

## Server — API

- One Nest module per domain: `module`, `controller`, `service`, `types`. No repository layer.
- Controllers stay thin: validate the body with a Zod schema (`safeParse`, then `throw new BadRequestException(...)`), pass `user.id` from `@CurrentUser()` to the service, return `{ data: ... }`. File downloads (`export/`) return CSV text with `Content-Disposition` instead.
- Services get `userId` as an argument and never touch the request object.
- Errors: throw Nest exceptions (`BadRequestException`, `NotFoundException`, `ForbiddenException`). Never hand-build error payloads.
- Routes are REST under the `/api` global prefix (see `docs/04_API_SPEC.md`). The transaction feed uses cursor pagination. Aggregates (net worth, cash flow, dashboard) are computed on the server, not in the client.
- External providers go behind a port, as `plaid/plaid.port.ts` does, with a real and a fake implementation. Never fabricate provider responses in real code.
- Webhooks that verify signatures keep the raw body (`main.ts`). Do not add body parsers in front of them.

## Server — Database

- Drizzle with `postgres`. Inject `DATABASE` (`db/db.module.ts`) and write queries inline in the service.
- One schema file per table in `db/schema/`, exported from `db/schema/index.ts`. Schema changes go through `pnpm db:push`.
- **Money is integer cents** in the account's ISO currency. Totals convert to the base currency at read (`FxService`). Dates are ISO 8601 strings.
- Multi-step writes run in a transaction (`db.transaction`).

## Types

- Server types in each domain's `[domain].types.ts`. Client copies in `client/src/types/`; keep them in sync with the server DTO when one changes.
- `type` for object shapes, unions, and most local types. `interface` only for props extending HTML attributes.
- **No `any`.** Use `unknown` and narrow, or a real type. Treat Biome's `noExplicitAny` warning as an error.
- `as Type` only for API responses and narrowed literals; comment if non-obvious.
- Client input is `unknown` until Zod parses it.

## Code Quality

- Single responsibility per function and component. No god components or functions.
- No `console.log` in commits.
- All async code needs explicit error handling. No empty catch blocks. Prefix unused catch vars with `_`.
- No unused variables or imports (Biome warns; fix them).

## Readability Over Comments

Code should explain itself. Reach for a better name or a smaller function before writing a comment.

- **Names carry intent.** Functions after what they do or answer (`invalidateLedger`, `isAssetType`), variables after what they hold. A name that needs a comment is the wrong name.
- **Small functions.** One job each, aim for under ~40 lines. If a block needs a heading comment, extract it into a function with that name.
- **Flat control flow.** Early returns and guard clauses. Name complex conditions: `const isPastDue = ...`.
- **No magic values.** Named constants instead of explaining a literal.
- **Tests describe themselves.** The scenario goes in the test name (`test("hides hidden accounts from net worth")`), not in comments.

**Comments: default to none.** Write one only for what the code cannot say:

- why a non-obvious choice was made (business rule, Plaid/Stripe quirk, workaround)
- invariants, ordering, or concurrency constraints
- required markers: `TODO`, lint directives, `CONVENTION-DEVIATION`, inline-style and `as Type` justifications

**Never write comments that** restate the code, narrate steps (`// Step 1`), label JSX sections (`{/* Header */}`), record history (`// previously ...`), or describe what an assert checks.

## Naming Conventions

| Context                   | Convention                         | Example                                  |
| ------------------------- | ---------------------------------- | ---------------------------------------- |
| Client files              | kebab-case                         | `net-worth-hero.tsx`, `format.ts`        |
| Hook files                | `use-` + kebab-case                | `use-accounts.ts`                        |
| Components                | PascalCase, named export           | `NetWorthHero`, `AccountsPage`           |
| Page components           | PascalCase + `Page`                | `CashFlowPage` in `pages/cash-flow.tsx`  |
| Server files              | `[domain].[role].ts`               | `accounts.service.ts`                    |
| Nest classes              | PascalCase + role                  | `AccountsController`, `FxService`        |
| Drizzle tables            | camelCase export, snake_case table | `bankAccount` / `bank_account`           |
| Variables                 | camelCase                          | `userId`, `isLoading`                    |
| Module-level constants    | UPPER_SNAKE_CASE                   | `DISPLAY_GROUPS`, `PLAID_PORT`           |
| Booleans                  | `is` / `has` / `can` / `should`    | `isHidden`, `hasError`                   |
| Types                     | PascalCase                         | `BankAccountDto`, `NetWorthRange`        |
| CSS custom properties     | `--kebab-case`                     | `--muted-foreground`                     |
| E2E specs                 | `[area].spec.ts`                   | `cash-flow.spec.ts`                      |

## Agent skills

### Issue tracker

Linear, team `CAP`, project The Money Airport, via the Linear connector. See `docs/agents/issue-tracker.md`.

### Triage labels

Default roles: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context. Glossary is `CONTEXT.md` at the repo root. ADRs go in `docs/adr/`. See `docs/agents/domain.md`.

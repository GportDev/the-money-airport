# Database Schema — Money Airport

All monetary values stored as **integers in cents** in the BankAccount’s ISO currency. Totals convert to the User’s Base currency at read (or via cached base cents). Display conversion happens in the frontend.

The schema supports a widget dashboard (snapshots, rollups, goals, recurring) — not a spreadsheet of cells. Language: `CONTEXT.md`.

---

## Entity Relationship Diagram

```
User (BetterAuth)
 ├── 1:1 → Billing (Stripe Customer + Subscription)
 ├── 1:N → PlaidItem (bank connections)
 │         └── 1:N → BankAccount
 ├── 1:N → BankAccount (Plaid or manual)
 │         ├── 1:N → Transaction
 │         │         └── N:1 → Category
 │         ├── 1:N → AccountBalanceSnapshot
 │         ├── 1:N → CardStatement   (credit only)
 │         ├── 0:1 → CardBenefits    (credit only)
 │         ├── 0:1 → LoanTerms       (loan only)
 │         ├── 0:1 → GoalAccount (exclusive)
 │         └── 1:N → Goal (as Fund host)
 ├── 1:N → Category (kind + budget_group; includes Uncategorized)
 ├── 1:N → Budget (per category per month)
 ├── 1:N → RecurringItem
 ├── 1:N → Goal
 │         ├── 1:N → GoalAccount     (funding = accounts)
 │         └── 1:N → GoalFundEntry   (funding = fund)
 ├── 1:N → ForecastSection
 │         ├── 1:N → ForecastRow
 │         │          ├── 0:1 → Category
 │         │          ├── 0:1 → RecurringItem
 │         │          ├── 0:1 → BankAccount (pay-from)
 │         │          ├── 0:1 → Goal (Fund target)
 │         │          └── 1:N → ForecastCell  (plan amounts only)
 │         └── 1:N → ForecastOneOff
 ├── 1:N → RetailAccount (a store login)
 │         ├── 1:N → RetailOrder
 │         │         └── 1:N → RetailOrderItem
 │         └── 1:N → RetailCharge
 │                    ├── 0:1 → Transaction
 │                    └── 1:N → RetailChargeItem (an item's share, and its part)
 ├── 1:N → RetailProductCategory (remembered per store and product)
 ├── 1:1 → UserSettings (dashboard layout JSON, base currency, plan settings)
 └── FxRate (shared daily quotes; not per-user)
```

---

## Tables

### `user` / `session` / `account` (BetterAuth)

Managed by BetterAuth. Do not modify directly. BetterAuth creates these tables automatically:

- `user` — id, email, name, emailVerified, image, createdAt, updatedAt
- `session` — id, userId, token, expiresAt, ipAddress, userAgent
- `account` — id, userId, providerId, providerAccountId, ...

> **Note:** BetterAuth's `account` table is for OAuth providers (Google, etc.), NOT bank accounts. Bank accounts use `bank_account` below.

---

### `plaid_item`

Represents a single Plaid connection (one per institution).

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `plaid_item_id` | `text` | UNIQUE, NOT NULL |
| `access_token` | `text` | NOT NULL, encrypted at app level |
| `institution_id` | `text` | |
| `institution_name` | `text` | |
| `institution_logo` | `text` | URL or base64 from Plaid, nullable |
| `cursor` | `text` | Plaid sync cursor |
| `status` | `text` | `active` \| `error` \| `disconnected` |
| `error_code` | `text` | Plaid error code if status=error |
| `last_synced_at` | `timestamptz` | |
| `created_at` | `timestamptz` | default `now()` |
| `updated_at` | `timestamptz` | default `now()` |

---

### `pluggy_credential`

The User's own Pluggy application, shared by all their Pluggy connections.

| Column | Type | Constraints |
|--------|------|------------|
| `user_id` | `text` | PK, FK → user.id, ON DELETE CASCADE |
| `client_id` | `text` | NOT NULL |
| `client_secret` | `text` | NOT NULL, encrypted at app level. Never returned by the API |
| `created_at` / `updated_at` | `timestamp` | default `now()` |

---

### `pluggy_connection`

One Brazilian bank authorized in Pluggy Passport.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, ON DELETE CASCADE, NOT NULL |
| `pluggy_item_id` | `text` | NOT NULL, UNIQUE with `user_id` |
| `institution_name` | `text` | NOT NULL. Typed by the User |
| `status` | `text` | `active` \| `disconnected` |
| `error_code` | `text` | Pluggy's code from the last refresh; null once one succeeds |
| `bank_read_at` | `timestamp` | When Pluggy last read the bank. Accounts show this as last updated |
| `checked_at` | `timestamp` | When the app last asked Pluggy. The check on open waits 6 hours after it |
| `access_ends_on` | `date` | When the bank's authorization ends; null when it has no end |
| `created_at` / `updated_at` | `timestamp` | default `now()` |

---

### `bank_account`

Individual accounts — linked through Plaid or Pluggy, or manual (vehicles, property, cash on hand).

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `plaid_item_id` | `uuid` | FK → plaid_item.id, nullable |
| `plaid_account_id` | `text` | UNIQUE, nullable |
| `pluggy_connection_id` | `uuid` | FK → pluggy_connection.id, nullable |
| `pluggy_account_id` | `text` | UNIQUE with `user_id`, nullable. `investments:{item id}:{currency}` for a bank's investments, which have no account at Pluggy |
| `source` | `text` | `plaid` \| `pluggy` \| `manual`, NOT NULL, default `plaid` |
| `name` | `text` | NOT NULL. Shown in the app; the User's rename survives syncs |
| `plaid_name` | `text` | Plaid's name, refreshed on every sync |
| `official_name` | `text` | |
| `display_group` | `text` | `cash` \| `credit` \| `investment` \| `loan` \| `vehicle` \| `other` |
| `type` | `text` | `checking` \| `savings` \| `credit` \| `investment` \| `loan` \| `vehicle` \| `other` |
| `subtype` | `text` | |
| `mask` | `text` | Last 4 digits |
| `current_balance` | `integer` | In cents. Credit/loan: amount owed (positive liability) |
| `available_balance` | `integer` | In cents |
| `credit_limit` | `integer` | In cents, nullable — used for utilization bars |
| `iso_currency_code` | `text` | default `USD` |
| `is_asset` | `boolean` | default `true` (false for credit cards and loans) |
| `is_hidden` | `boolean` | default `false` — omit from net worth, Budget scope, Goals |
| `in_cash_plan` | `boolean` | Operating cash. Default `true` when `type = checking`, else `false` |
| `in_debt_plan` | `boolean` | Default `true` for liabilities; ignored for assets |
| `debt_priority` | `integer` | nullable — order under the `custom` debt strategy |
| `apr_bps` | `integer` | nullable — purchase APR in basis points (2900 = 29.00%). Credit and loan |
| `apy_bps` | `integer` | nullable — savings/investment APY in basis points, User-entered |
| `statement_close_day` | `integer` | 1-31, nullable — credit only |
| `payment_due_day` | `integer` | 1-31, nullable — credit only |
| `payment_rule` | `text` | `statement_balance` \| `new_charges` \| `minimum` \| `fixed`, default `statement_balance` — credit only |
| `fixed_payment` | `integer` | Cents, nullable — used when `payment_rule = fixed` |
| `pay_ahead_days` | `integer` | 0-10, default 0 — credit only. Days before the due date the plan pays the card (CONTEXT: Pay ahead) |
| `overridden_fields` | `text[]` | Card-term columns and `name` the User set by hand; Plaid syncs skip them |
| `sort_order` | `integer` | Nullable. The User's drag order on the Credit Cards page; null sorts after ordered cards |
| `last_synced_at` | `timestamptz` | |
| `created_at` | `timestamptz` | default `now()` |
| `updated_at` | `timestamptz` | default `now()` |

**Indexes:** `(user_id)`, `(plaid_item_id)`, `(pluggy_connection_id)`, `(user_id, display_group)`

**Net worth:** sum of visible asset balances − sum of visible liability balances, each converted to Base at the **latest** Exchange rate. Hidden BankAccounts are omitted. Manual BankAccounts are included. Unofficial/crypto currencies are omitted from the total.

---

### `card_statement`

One closed Statement of a credit BankAccount. From Plaid Liabilities (`last_statement_balance`, `minimum_payment_amount`, `next_payment_due_date`, `last_statement_issue_date`), from Pluggy's closed bills (`totalAmount`, `minimumPaymentAmount`, `dueDate`, `billClosingDate`; without a closing date, the card's `statement_close_day`), entered by the User, or read by a Statement import. A sync only changes rows of its own `source`.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `bank_account_id` | `uuid` | FK → bank_account.id, ON DELETE CASCADE, NOT NULL |
| `period_start` | `date` | NOT NULL |
| `period_end` | `date` | NOT NULL — the close date |
| `statement_balance` | `integer` | Native cents, NOT NULL |
| `minimum_payment` | `integer` | Native cents, nullable |
| `due_date` | `date` | nullable |
| `source` | `text` | `plaid` \| `pluggy` \| `manual` \| `import`, NOT NULL |
| `created_at` | `timestamptz` | default `now()` |
| `updated_at` | `timestamptz` | default `now()` |

**Unique:** `(bank_account_id, period_end)`

**Index:** `(bank_account_id, period_end DESC)` — latest Statement

Current period spend = sum of the card's non-Transfer Transactions dated after the latest `period_end`. When Plaid gives no `period_start`, use the previous Statement's `period_end + 1` (or `period_end − 1 month + 1` for the first).

---

### `card_benefits`

The Card benefits of one credit BankAccount, copied from a Card product preset (`server/src/card-benefits/presets/`) or entered through the API. Rewards earned, Benefit credit status, and the Better card are computed at read time, never stored.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, ON DELETE CASCADE, NOT NULL |
| `bank_account_id` | `uuid` | FK → bank_account.id, ON DELETE CASCADE, UNIQUE, NOT NULL |
| `preset_key` | `text` | nullable — null = entered through the API |
| `product_name` | `text` | NOT NULL |
| `reward_currency` | `text` | `cash_back` \| `points` \| `miles`, NOT NULL |
| `unit_value` | `integer` | Hundredths of a cent per unit (125 = 1.25¢), NOT NULL — always `100` for `cash_back` |
| `base_rate_per_100` | `integer` | Units per $100 of spend (200 = 2%), NOT NULL |
| `earn_rules` | `jsonb` | `EarnRule[]`, default `[]` |
| `credits` | `jsonb` | `BenefitCredit[]`, default `[]` |
| `perks` | `jsonb` | `CardPerk[]`, default `[]` |
| `annual_fee` | `integer` | Native cents, nullable |
| `created_at` | `timestamptz` | default `now()` |
| `updated_at` | `timestamptz` | default `now()` |

**Index:** `(user_id)`

JSON shapes are the `EarnRule`, `BenefitCredit`, and `CardPerk` types in `docs/04_API_SPEC.md`. Cap and credit amounts are native cents.

---

### `loan_terms`

Optional repayment facts for one loan BankAccount. The Amortization schedule is computed at read time, never stored.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `bank_account_id` | `uuid` | FK → bank_account.id, ON DELETE CASCADE, UNIQUE, NOT NULL |
| `principal` | `integer` | Native cents, nullable |
| `term_months` | `integer` | nullable |
| `first_payment_date` | `date` | nullable |
| `payment_day` | `integer` | 1-31, nullable |
| `scheduled_payment` | `integer` | Native cents, nullable — null = computed from principal, `bank_account.apr_bps`, term |
| `extra_payment` | `integer` | Native cents, default `0` |
| `source` | `text` | `plaid` \| `manual`, NOT NULL |
| `created_at` | `timestamptz` | default `now()` |
| `updated_at` | `timestamptz` | default `now()` |

Scheduled payment (when null) = `round(P · r / (1 − (1 + r)^−n))` with `r = apr / 12`, `n = term_months`; `r = 0` → `P / n`. Balance-only loans have no row, or a row with null principal/term.

---

### `account_balance_snapshot`

Daily balance per account for net-worth charts and account sparklines.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `bank_account_id` | `uuid` | FK → bank_account.id, ON DELETE CASCADE, NOT NULL |
| `date` | `date` | NOT NULL |
| `balance` | `integer` | In cents, NOT NULL |
| `is_estimated` | `boolean` | NOT NULL, default `false` |
| `created_at` | `timestamptz` | default `now()` |

**Unique:** `(bank_account_id, date)`

**Indexes:** `(user_id, date)`, `(bank_account_id, date)`

Written on Plaid sync and when a manual account balance is edited. Missing days are treated as carry-forward of the last known snapshot at query time.

Estimated rows (`is_estimated = true`) are past balances of Plaid cash and credit BankAccounts rebuilt from posted transactions on every sync. They cover only days before the account's earliest synced row, are deleted and rebuilt each sync, and a synced balance written on an estimated day replaces it. Readers treat both kinds the same.

---

### `category`

User-defined transaction categories.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `name` | `text` | NOT NULL |
| `color` | `text` | Hex color, default `#6B7280` |
| `icon` | `text` | One emoji, NOT NULL, default `🏷️`. Rows from before the emoji kit may hold a lucide key; the client draws those as the nearest emoji |
| `kind` | `text` | `income` \| `expense` \| `transfer`, NOT NULL, default `expense`. Only `expense` has a `budget_group` |
| `budget_group` | `text` | `fixed` \| `flexible` \| `non_monthly` \| null (income categories are null) |
| `is_default` | `boolean` | default `false` (seeded categories) |
| `is_uncategorized` | `boolean` | default `false` — exactly one per User; cannot be deleted |
| `is_group` | `boolean` | NOT NULL, default `false`. A group: gathers Transactions through `transaction.group_id`, always `expense`, never a `category_id` |
| `starts_on` / `ends_on` | `date` | nullable, groups only, both or neither. The days whose Transactions the group offers to add |
| `is_archived` | `boolean` | NOT NULL, default `false`, groups only |
| `created_at` | `timestamptz` | default `now()` |

**Unique:** `(user_id, name)`

Partial unique: one `is_uncategorized = true` per `user_id`.

**Seed defaults (expense, with budget_group):**

| Name | budget_group |
|------|----------------|
| Housing, Utilities, Insurance, Debt Payment | `fixed` |
| Groceries, Transport, Dining, Entertainment, Shopping, Healthcare, Subscriptions, Giving | `flexible` |
| Education | `non_monthly` |
| Uncategorized (`is_uncategorized=true`) | `non_monthly` |

**Seed defaults (income):** Salary (`kind=income`). Savings Transfer is `expense` / `non_monthly`. Transfer is `kind=transfer`, and is re-seeded for a User left with no transfer Category.

---

### `transaction`

All transactions from all accounts + manual entries.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `bank_account_id` | `uuid` | FK → bank_account.id, nullable (null = manual, unassigned) |
| `category_id` | `uuid` | FK → category.id, NOT NULL |
| `group_id` | `uuid` | FK → category.id (an `is_group` row), ON DELETE SET NULL, nullable. When set, the row counts under it instead of `category_id` |
| `split_parent_id` | `uuid` | FK → transaction.id, ON DELETE CASCADE, nullable; set on the extra parts of a split |
| `plaid_transaction_id` | `text` | nullable (null = manual); unique per `(user_id, plaid_transaction_id)` |
| `pending_transaction_id` | `text` | Plaid id of the pending row this posted row replaced |
| `pluggy_transaction_id` | `text` | nullable; unique per `(user_id, pluggy_transaction_id)` |
| `bank_mark` | `text` | What Pluggy says the movement is: `transfer` \| `boleto` \| `card_payment` \| `interest` \| `investment` (put into or taken out of one: a savings Transfer); null when it changes nothing |
| `parcela_number`, `parcela_count` | `integer` | Set on a parcela ("3/10"), null otherwise |
| `parcela_purchased_on` | `date` | The day of the purchase the parcela belongs to |
| `name` | `text` | NOT NULL |
| `merchant_name` | `text` | |
| `merchant_logo_url` | `text` | From Plaid when available |
| `amount` | `integer` | In cents, **native** currency. Positive = income, Negative = expense |
| `iso_currency_code` | `text` | NOT NULL, copied from BankAccount at ingest |
| `date` | `date` | NOT NULL |
| `pending` | `boolean` | default `false` |
| `plaid_category` | `text[]` | Plaid legacy category array |
| `plaid_pfc_primary` | `text` | Plaid personal_finance_category.primary |
| `plaid_pfc_detailed` | `text` | Plaid personal_finance_category.detailed; `INCOME_INTEREST_EARNED` drives the Fund interest split |
| `notes` | `text` | |
| `tags` | `text[]` | `transfer` \| `savings_transfer` for internal pairs |
| `is_manual` | `boolean` | default `false` |
| `category_locked` | `boolean` | default `false`; set when the User picks a Category. Sync never changes a locked Category |
| `tags_locked` | `boolean` | default `false`; set when the User toggles the transfer tag. Transfer pairing skips locked rows |
| `name_locked` | `boolean` | default `false`; set when the User renames it. Sync keeps the User's name |
| `merchant_locked` | `boolean` | default `false`; set when the User picks its merchant. Sync keeps merchant and logo |
| `refund_of_id` | `uuid` | FK → transaction.id, ON DELETE SET NULL. On a refund: the expense it pays back |
| `linked_transfer_id` | `uuid` | FK → transaction.id, ON DELETE SET NULL, nullable. The other side of a transfer between currencies, linked by hand |
| `external_id` | `text` | nullable; the OFX `FITID` of a Statement import line. Unique per `(user_id, bank_account_id, external_id)` |
| `statement_confirmed` | `boolean` | default `false`; set when a Statement import matched or added the row |
| `not_on_statement` | `boolean` | nullable. Hand-entered rows only: `null` not checked, `true` Not on statement, `false` the User chose Keep |
| `created_at` | `timestamptz` | default `now()` |
| `updated_at` | `timestamptz` | default `now()` |

**Pending to posted:** when Plaid sends a posted row with `pending_transaction_id`, the existing pending row is updated in place (new Plaid id, `pending=false`), so its id, Category, notes, and tags survive. The pending id Plaid then lists in `removed` no longer matches anything. Pluggy has no such link: a new id with the same amount as a row that disappeared, within 3 days, takes over that row.

**Split:** the original row keeps the first part (its Category and amount change); every other part is a child row with `split_parent_id`, copying the parent's account, name, merchant, date, pending, tags, and group. The parts always add up to the original amount, so aggregates stay plain sums. When Plaid resends the parent, ingest sets its amount to Plaid's amount minus the child parts and copies account, name, merchant, date, and pending onto the children. Removing the parent removes its parts.

**Indexes:**
- `(split_parent_id)` — split lookups
- `(refund_of_id)` — refunds of an expense
- `(user_id, date DESC)` — feed and cash-flow queries
- `(user_id, category_id)` — budget/report queries
- `(user_id, group_id)` — a group's Transactions
- `(bank_account_id, date)` — account-specific queries
- `(user_id, plaid_transaction_id)` unique — upsert on sync
- `(user_id, pluggy_transaction_id)` unique — upsert on sync
- `(user_id, bank_account_id, external_id)` unique — Statement import skips lines it already stored
- Search uses `ILIKE` on `name` / `merchant_name` / `notes`; add `pg_trgm` GIN indexes if feeds get large

**Amount convention:** Plaid returns positive = debit (money leaving), negative = credit (money coming in). **Normalize on ingest:** flip the sign so that positive = income, negative = expense.

**Counted Category:** Budget, Reports, and Category Actuals read `coalesce(group_id, category_id)` (`transactions/counted-category.ts`).

**Category on ingest:** assign Uncategorized, then if still Uncategorized, best-effort map `plaid_pfc_primary` (or Plaid primary name) onto a seeded Category name. Never overwrite a User-set Category on later syncs.

**Transfer pairing:** after sync, pair two Transactions (same User, different `bank_account_id`, opposite signs, equal `|amount|`, same `iso_currency_code`, dates within 3 days, `plaid_pfc_primary` in `TRANSFER` / `LOAN_PAYMENTS`, or `bank_mark` `transfer`, `boleto`, or `card_payment`). A `boleto` or `card_payment` that leaves an account pairs only with a `card_payment` a card received. That card side is tagged at ingest, with or without a pair. Tag both `transfer` (or `savings_transfer` if Category is Savings Transfer). No cross-currency pairs. Totals that exclude Transfers also exclude `savings_transfer`.

**Statement import:** for manual credit BankAccounts only, in one DB transaction. A line matches a hand-entered row (`is_manual`, no `external_id`, not a split part) on the same account with the same amount (a split parent counts its parts) and a date within 3 days; ties go to the closest date, then the most similar name. A match takes the line's date, amount, and `external_id` and sets `statement_confirmed`; a split parent keeps the first part. Unmatched lines are inserted with the User's Rules (else Uncategorized) and `statement_confirmed`. Unmatched hand-entered rows dated from `period_start` to `period_end − 3` get `not_on_statement = true`, unless the User kept them earlier. The Statement is upserted by `(bank_account_id, period_end)` with source `import`; when it is the newest, the card's `current_balance` becomes its balance plus the net of Transactions dated after the close, and today's snapshot is written.

**Disconnect:** do not cascade-delete Transactions or BankAccounts. Set `plaid_item.status` or `pluggy_connection.status` to `disconnected`.

---

### `transaction_rule`

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK |
| `user_id` | `text` | FK → user.id, NOT NULL, ON DELETE CASCADE |
| `merchant` | `text` | NOT NULL; matched case-insensitively against `coalesce(merchant_name, name)` |
| `amount` | `integer` | Native cents, signed; null matches any amount |
| `category_id` | `uuid` | FK → category.id, NOT NULL, ON DELETE CASCADE |
| `created_at` | `timestamptz` | default `now()` |

---

### Retail Sync tables

Every table has `id` (`uuid`, PK) and `user_id` (FK → user.id, NOT NULL, ON DELETE CASCADE). Money is integer cents.

**`retail_account`**: one store login. `store` (`amazon | walmart | sams_club | home_depot | lowes`), `label`, `account_key` (a hash of the store's customer id, null when the store shows none), `sync_state` (`never | syncing | synced | sign_in | failed`), `sync_error`, `sync_state_at`, `last_synced_at`. Unique on `(user_id, store, account_key)`.

**`retail_order`**: `account_id` (FK, cascade), `order_number`, `ordered_on`, `currency`, `total` (before gift cards and points), `tax`, `shipping`, `paid_otherwise`, `url`. Unique on `(account_id, order_number)`, so sending an order again updates it.

**`retail_order_item`**: `order_id` (FK, cascade), `item_key`, `position`, `product_id`, `title`, `department`, `quantity`, `price` (the whole line, before tax), `tax`, `shipment`, `category_id` (FK, set null), `category_source` (`user | department | ai`). Unique on `(order_id, item_key)`.

**`retail_charge`**: money taken or given back once. `account_id` (FK, cascade), `charge_key`, `kind` (`charge | refund`), `method` (`card | store_credit`), `amount` (above 0), `currency`, `charged_on`, `card_last4`, `order_numbers`, `covers` (`order | items | unknown`), `item_keys`, `transaction_id` (FK, set null; for a split, the row that keeps the first part), `state` (`open | applied | undone`), `replaced` (jsonb, what Undo puts back), `applied_parts` (jsonb; a difference from the live parts means the User edited one, so Retail Sync stops updating it). Unique on `(account_id, charge_key)`.

**`retail_charge_item`**: an item's share of an applied charge, tax and shipping included. `charge_id`, `item_id`, `amount`, `part_id` (FK → transaction.id, set null). Shares of a charge always add up to it, and a part is the sum of its items.

**`retail_product_category`**: the Category a product gets next time. `store`, `product_key` (the product id, or the title without one), `category_id` (null when AI was unsure, so the product is not sent again), `source` (`user | ai`). Unique on `(user_id, store, product_key)`.

---

### `budget`

**Legacy (CAP-97).** Read only by `pnpm db:migrate-plan`, which moves each row into a plan line (`forecast_row` + `forecast_cell`) and records it in `plan_line_id`. Budget reads and writes plan lines; drop this table once the migration has run everywhere.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `category_id` | `uuid` | FK → category.id, NOT NULL |
| `month` | `date` | First day of month (e.g., 2026-08-01) |
| `amount` | `integer` | Planned amount in **Base** cents |
| `plan_line_id` | `uuid` | Nullable. The plan line this row moved into; null until migrated |
| `created_at` | `timestamptz` | default `now()` |
| `updated_at` | `timestamptz` | default `now()` |

**Unique:** `(user_id, category_id, month)`

---

### `recurring_item`

**Legacy (CAP-97).** Recurring bills are plan lines with Recurring fields (`forecast_row.cadence` set). `pnpm db:migrate-plan` moves each row into one and records it in `plan_line_id`; drop this table once the migration has run everywhere.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `bank_account_id` | `uuid` | FK → bank_account.id, nullable |
| `category_id` | `uuid` | FK → category.id, nullable |
| `merchant_name` | `text` | NOT NULL |
| `merchant_logo_url` | `text` | |
| `amount` | `integer` | Typical amount in cents (expense stored negative or absolute — **use absolute cents, treat as outflow**) |
| `cadence` | `text` | `weekly` \| `monthly` \| `yearly`, NOT NULL |
| `next_date` | `date` | NOT NULL |
| `is_manual` | `boolean` | default `false` |
| `is_active` | `boolean` | default `true` |
| `last_paid_on` | `date` | nullable |
| `plan_line_id` | `uuid` | Nullable. The plan line this row moved into; null until migrated |
| `created_at` | `timestamptz` | default `now()` |
| `updated_at` | `timestamptz` | default `now()` |

**Indexes:** `(user_id, next_date)`, `(user_id, is_active)`

V1 detection: group transactions by merchant over ≥2 months with similar amounts; user can confirm, skip, or edit. Mark paid / skip do **not** insert a Transaction.

---

### `goal`

Save-up and pay-down Goals. Progress is **not** stored.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `name` | `text` | NOT NULL |
| `type` | `text` | `save_up` \| `pay_down`, NOT NULL |
| `funding` | `text` | `accounts` \| `fund`, NOT NULL, default `accounts`. `fund` only with `save_up` |
| `host_bank_account_id` | `uuid` | FK → bank_account.id, ON DELETE CASCADE, nullable — required when `funding = fund`; must be a visible asset |
| `icon` | `text` | NOT NULL, default `💰` — one emoji, like a Category icon; shown instead of a thumbnail in V1 |
| `color` | `text` | NOT NULL, default `#10B981` |
| `thumbnail_url` | `text` | nullable; unused in V1 (no uploads) |
| `target_amount` | `integer` | Base cents, NOT NULL |
| `target_date` | `date` | nullable |
| `sort_order` | `integer` | default `0` |
| `created_at` | `timestamptz` | default `now()` |
| `updated_at` | `timestamptz` | default `now()` |

**Index:** `(host_bank_account_id)`

**Progress** is computed at read time. Accounts funding: sum of associated BankAccount `current_balance` converted to Base at the latest Exchange rate. Save-up current = that sum. Pay-down current display = remaining owed (that sum); bar = `(target − remaining) / target`. Zero associations → 0. Fund funding: sum of `goal_fund_entry.amount` (native host currency) converted to Base at the latest rate.

**Unassigned** for a host = host `current_balance` − sum of its Funds (native). Negative → warning only.

**Status** is computed at read time. No target date or nothing left to do → `on_track`. Target date in the past with money left → `at_risk`. Otherwise `at_risk` when remaining ÷ months left (at least 1) is more than the User's average monthly net cash flow (income − expenses, Transfers excluded, Base at the latest rate) over the last 3 full months. No stored status column.

---

### `goal_account`

Exclusive association of a BankAccount to a Goal.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `goal_id` | `uuid` | FK → goal.id, ON DELETE CASCADE, NOT NULL |
| `bank_account_id` | `uuid` | FK → bank_account.id, ON DELETE CASCADE, NOT NULL |
| `created_at` | `timestamptz` | default `now()` |

**Unique:** `(bank_account_id)` — a BankAccount belongs to at most one Goal. Associating an account already on another Goal **moves** the row.

**App rules:** save-up Goals only accept `is_asset = true`. Pay-down Goals accept at most one `is_asset = false` BankAccount (refuse a second). Hidden BankAccounts cannot be associated. Only `funding = accounts` Goals have rows here. A BankAccount that is any Goal's `host_bank_account_id` cannot be associated (and vice versa).

---

### `goal_fund_entry`

Dated movements on a Fund (CONTEXT: Fund entry).

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `goal_id` | `uuid` | FK → goal.id, ON DELETE CASCADE, NOT NULL |
| `date` | `date` | NOT NULL |
| `amount` | `integer` | Native host cents, signed: + deposit / interest, − withdrawal |
| `kind` | `text` | `deposit` \| `withdrawal` \| `interest`, NOT NULL |
| `transaction_id` | `uuid` | FK → transaction.id, ON DELETE CASCADE, nullable |
| `note` | `text` | nullable |
| `created_at` | `timestamptz` | default `now()` |

**Index:** `(goal_id, date)`. **Unique index:** `(goal_id, transaction_id)` (a unique index, not a constraint, so `drizzle-kit push` never prompts).

**App rules:** a Transaction backs at most one deposit or withdrawal entry, and only when it is on the Fund's host; its date and amount become the entry's. Deleting the Transaction deletes every entry made from it.

Interest split (after each Plaid sync): each posted Transaction on a host with `plaid_pfc_detailed = INCOME_INTEREST_EARNED` and amount > 0 that has no entries yet is split across that host's Funds pro rata by Fund balance at the start of the Transaction's month. Funds at 0 or below get nothing; if none is positive the interest stays Unassigned. Each share is floored to the cent and the leftover cents go to the largest Fund, so the parts add up exactly. A split Transaction is never split again.

---

### `forecast_section`

Defines a section in the forecast (Revenue, Savings, Fixed Expenses, Variable Expenses). The Debt section in the UI is computed by the engine and has no row here.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `name` | `text` | NOT NULL |
| `type` | `text` | `revenue` \| `savings` \| `fixed_expense` \| `variable_expense` |
| `sort_order` | `integer` | Display order |
| `created_at` | `timestamptz` | default `now()` |

**Unique:** `(user_id, name)`

---

### `installment_plan`

A card purchase billed in monthly installments (CONTEXT: Installment plan).

| Column | Type | Notes |
|--------|------|-------|
| `id` | `uuid` | PK |
| `user_id` | `text` | FK → user.id, ON DELETE CASCADE |
| `transaction_id` | `uuid` | FK → transaction.id, ON DELETE CASCADE. Unique: one plan per purchase |
| `bank_account_id` | `uuid` | FK → bank_account.id, ON DELETE CASCADE. The credit card |
| `count` | `integer` | 2-60 installments |
| `first_month` | `text` | `YYYY-MM` of the Statement close that bills installment 1 |
| `installment_amount` | `integer` | Native cents per installment, positive; the last one takes what is left |
| `created_at`, `updated_at` | `timestamp` | |

### `forecast_row`

A **plan line** (CAP-97): one model behind Budget, Recurring, and the Forecast Year tab (e.g., "Rent", "Salary", "Groceries"). A line with `cadence` set is Recurring and fills months with no stored `forecast_cell` from its cadence.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `section_id` | `uuid` | FK → forecast_section.id, NOT NULL, ON DELETE CASCADE |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `name` | `text` | NOT NULL |
| `category_id` | `uuid` | FK → category.id, nullable |
| `recurring_item_id` | `uuid` | Legacy FK → recurring_item.id, read only by the migration |
| `recurring_line_id` | `uuid` | FK → forecast_row.id, ON DELETE SET NULL, nullable — reads Actuals from that Recurring line's merchant |
| `day_of_month` | `integer` | Due date / pay day (1-31), nullable |
| `bank_account_id` | `uuid` | FK → bank_account.id, ON DELETE SET NULL, nullable — pay-from / receive-into. Null = Operating cash. A credit BankAccount puts the spend on that card |
| `goal_id` | `uuid` | FK → goal.id, ON DELETE SET NULL, nullable — savings rows only; a Fund the deposits grow |
| `installment_count` | `integer` | Nullable. Set on a row paid in installments: how many months it lasts |
| `first_installment_month` | `text` | Nullable `YYYY-MM`, set with `installment_count`. The row plans only those months, named "n/N" |
| `merchant_name` | `text` | Recurring only. Actuals and Paid match this merchant |
| `merchant_logo_url` | `text` | Recurring only |
| `cadence` | `text` | `weekly` \| `monthly` \| `yearly`; null = not Recurring |
| `next_date` | `date` | Recurring only. The schedule runs back and forward from it |
| `recurring_amount` | `integer` | Recurring only. Absolute cents per occurrence in the pay-from BankAccount's currency (Base when none) |
| `is_active` | `boolean` | default `true`. An inactive Recurring line fills no months |
| `is_manual` | `boolean` | default `true`; false when added from detection |
| `last_paid_on` | `date` | Recurring only, nullable |
| `sort_order` | `integer` | Display order within section |
| `created_at` | `timestamptz` | default `now()` |

**Actuals** are not stored. A Recurring line (or one whose `recurring_line_id` is set) matches that line's `merchant_name` + optional `bank_account_id`; else Category. Neither → plan only.

---

### `plan_line_payment`

Mark paid (CAP-98): a plan line's month counts as Paid without a Transaction.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL, ON DELETE CASCADE |
| `forecast_row_id` | `uuid` | FK → forecast_row.id, NOT NULL, ON DELETE CASCADE |
| `year` | `integer` | NOT NULL |
| `month` | `integer` | NOT NULL, 1-12 |
| `paid_on` | `date` | NOT NULL |
| `created_at` | `timestamptz` | default `now()` |

**Unique:** `(forecast_row_id, year, month)`

---

### `forecast_one_off`

A single dated plan item (CONTEXT: One-off).

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, NOT NULL |
| `section_id` | `uuid` | FK → forecast_section.id, ON DELETE CASCADE, NOT NULL |
| `name` | `text` | NOT NULL |
| `date` | `date` | NOT NULL — expected date |
| `amount` | `integer` | Base cents, signed: + inflow, − outflow |
| `bank_account_id` | `uuid` | FK → bank_account.id, ON DELETE SET NULL, nullable — null = Operating cash |
| `category_id` | `uuid` | FK → category.id, nullable |
| `goal_id` | `uuid` | FK → goal.id, ON DELETE SET NULL, nullable — Fund deposit/withdrawal |
| `status` | `text` | `expected` \| `done` \| `cancelled`, default `expected` |
| `matched_transaction_id` | `uuid` | FK → transaction.id, ON DELETE SET NULL, nullable |
| `created_at` | `timestamptz` | default `now()` |
| `updated_at` | `timestamptz` | default `now()` |

**Index:** `(user_id, date)`, `(user_id, status)`

Matching runs after each sync for `expected` rows: same sign, `|amount|` within 5%, date within ±7 days, same BankAccount when set. Only `expected` items count in the projection; `done` items are already in balances.

---

### `forecast_cell`

Plan amounts only. One cell per row per month. The UI edits these in a **drawer** (copy-across-months), not a 12-column grid.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `forecast_row_id` | `uuid` | FK → forecast_row.id, NOT NULL, ON DELETE CASCADE |
| `year` | `integer` | NOT NULL |
| `month` | `integer` | 1-12, NOT NULL |
| `amount` | `integer` | Plan in **Base** cents |
| `updated_at` | `timestamptz` | default `now()` |

**Unique:** `(forecast_row_id, year, month)`

**Index:** `(forecast_row_id, year)` — fetch full year in one query

---

### `user_settings`

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, UNIQUE, NOT NULL |
| `currency` | `text` | Base currency, default `USD` |
| `dashboard_widgets` | `jsonb` | Widget id + order + visible. Default: budget, net_worth, spending, transactions, recurring |
| `budget_copy_forward` | `boolean` | default `false` |
| `safety_buffer` | `integer` | Base cents, default `15000` |
| `remittance_fixed_fee` | `integer` | Base cents per transfer to another currency, default 0 |
| `remittance_fee_bps` | `integer` | Percent of each transfer to another currency in basis points, default 0 |
| `safety_buffers` | `jsonb` | `{ [ISO code]: cents }`, default `{}`. Safety buffers for Operating cash in other currencies; missing = 0 |
| `payback_day` | `integer` | 1-31, nullable — null = last day of month |
| `debt_strategy` | `text` | `avalanche` \| `snowball` \| `custom`, default `avalanche` |
| `created_at` | `timestamptz` | default `now()` |
| `updated_at` | `timestamptz` | default `now()` |

`dashboard_widgets` example:

```json
[
  { "id": "budget", "visible": true, "order": 0 },
  { "id": "net_worth", "visible": true, "order": 1 },
  { "id": "spending", "visible": true, "order": 2 },
  { "id": "transactions", "visible": true, "order": 3 },
  { "id": "recurring", "visible": true, "order": 4 }
]
```

Credit Score widget is omitted until a bureau partner exists. Advice and Weekly Recap are not V1 widgets.

---

### `billing`

One Stripe Customer and one Subscription per User.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `text` | FK → user.id, UNIQUE, NOT NULL |
| `stripe_customer_id` | `text` | UNIQUE, nullable until Stripe succeeds |
| `stripe_subscription_id` | `text` | UNIQUE, nullable until Stripe succeeds |
| `stripe_price_id` | `text` | nullable — V1 is the Free $0 Price |
| `status` | `text` | Stripe subscription status, nullable |
| `created_at` | `timestamptz` | default `now()` |
| `updated_at` | `timestamptz` | default `now()` |

Created after signup. Null Stripe IDs are retried on later authenticated requests. Signup/login never wait on Stripe. Webhooks update `status` and IDs.

---

### `fx_rate`

Published daily rates. Shared, not per-User. Each pair is stored in one direction and divided for the other: Reais per unit for a pair with BRL, alphabetical order otherwise.

| Column | Type | Constraints |
|--------|------|------------|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `date` | `date` | NOT NULL |
| `from_currency` | `text` | ISO-4217, NOT NULL |
| `to_currency` | `text` | ISO-4217, NOT NULL |
| `rate` | `numeric` | NOT NULL |
| `source` | `text` | NOT NULL: `bcb` (Banco Central PTAX) or `ecb` |
| `created_at` | `timestamptz` | default `now()` |

**Unique:** `(date, from_currency, to_currency)`

P&L converts native Transaction amounts at the rate for `transaction.date`, or the last one published before it, at most 14 days back. Balances / net worth / Goal progress use the latest one, with the same 14-day limit. With none, the currency is left out of totals.

### `fx_pair`

Which days of a pair the source was asked for: from `covered_from` to the day of `checked_at`. A covered day without an `fx_rate` row is a weekend or holiday. Rates of a pair without this row are not used, and its first check replaces them.

| Column | Type | Constraints |
|--------|------|------------|
| `from_currency` | `text` | ISO-4217, PK with `to_currency` |
| `to_currency` | `text` | ISO-4217 |
| `covered_from` | `date` | NOT NULL |
| `checked_at` | `timestamptz` | NOT NULL; the latest rate is checked again after 6 hours |

---

## Drizzle Schema Example

```typescript
// src/db/schema/transaction.ts
import { pgTable, uuid, text, integer, date, boolean, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { bankAccount } from "./bank-account";
import { category } from "./category";

export const transaction = pgTable("transaction", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull().references(() => user.id),
  bankAccountId: uuid("bank_account_id").references(() => bankAccount.id),
  categoryId: uuid("category_id").notNull().references(() => category.id),
  plaidTransactionId: text("plaid_transaction_id").unique(),
  name: text("name").notNull(),
  merchantName: text("merchant_name"),
  merchantLogoUrl: text("merchant_logo_url"),
  amount: integer("amount").notNull(), // native cents
  isoCurrencyCode: text("iso_currency_code").notNull(),
  date: date("date").notNull(),
  pending: boolean("pending").default(false),
  notes: text("notes"),
  isManual: boolean("is_manual").default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});
```

---

## Migrations

Use `drizzle-kit` for schema migrations:

```bash
npx drizzle-kit generate   # Generate SQL migration from schema changes
npx drizzle-kit migrate    # Apply migrations
npx drizzle-kit studio     # Visual DB browser
```

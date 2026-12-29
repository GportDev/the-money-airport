# API Specification — Money Airport

**Base URL:** `/api`
**Auth:** All routes (except `/api/auth/*`, `/api/plaid/webhook`, and `/api/billing/webhook`) require a valid session cookie.
**Amounts:** Request/response KPI totals are **Base** cents (integer). Transaction rows include native `amount` + `isoCurrencyCode`. Frontend converts for display.
**Dates:** ISO 8601. Date-only fields use `YYYY-MM-DD`.
**Transfers:** Totals on dashboard spending, budgets, cash-flow, and reports income/expense **exclude** `transfer` / `savings_transfer` tags. Pending **counts**.

Endpoints return **widget-ready aggregates and grouped lists**. The client does not rebuild charts from a spreadsheet of cells.

---

## Standard Response Shape

```typescript
// Success
{ data: T }

// Success with cursor pagination (transaction feed)
{ data: T[], meta: { nextCursor: string | null, limit: number } }

// Error
{ error: { code: string, message: string } }
```

---

## Auth — `/api/auth`

BetterAuth handles these routes automatically. Key endpoints:

| Method | Path | Body | Response |
|--------|------|------|----------|
| POST | `/auth/sign-up/email` | `{ email, password, name }` | `{ user, session }` |
| POST | `/auth/sign-in/email` | `{ email, password }` | `{ user, session }` |
| POST | `/auth/sign-in/social` | `{ provider: "google" }` | Redirect |
| POST | `/auth/sign-out` | — | `{ success: true }` |
| GET | `/auth/session` | — | `{ user, session }` or 401 |

---

## Plaid — `/api/plaid`

| Method | Path | Body | Response | Notes |
|--------|------|------|----------|-------|
| POST | `/plaid/create-link-token` | — | `{ linkToken }` | Generate Plaid Link token |
| POST | `/plaid/exchange-token` | `{ publicToken, metadata }` | `{ item, accounts[] }` | Exchange public token, store access token, fetch accounts |
| POST | `/plaid/sync/:itemId` | — | `{ ok, skipped, added, modified, removed }` | Manual transaction sync + balance snapshot |
| POST | `/plaid/sync-all` | — | `{ items: number }` | "Refresh all" |
| DELETE | `/plaid/items/:itemId` | — | `{ success }` | Disconnect: keep history, status `disconnected` |
| POST | `/plaid/webhook` | Plaid webhook payload | 200 | No auth — verify webhook |

---

## Pluggy — `/api/pluggy`

Brazilian banks. `credentials` is `{ clientId, clientSecret }`, up to 200 characters each; leave it out to use the saved ones. No response holds the Client Secret, the CPF, the owner's name, or a full account number.

| Method | Path | Body | Response | Notes |
|--------|------|------|----------|-------|
| GET | `/pluggy` | — | `{ hasCredentials, connections: { id, bankName, status }[] }` | |
| PUT | `/pluggy/credentials` | `credentials` | `{ success }` | Saved only once Pluggy accepts them |
| POST | `/pluggy/find` | `{ itemId, bankName?, credentials? }` | `{ bankName, accounts: { pluggyAccountId, name, type, mask, currentBalance, isoCurrencyCode }[], unavailable: { name, reason }[] }` (200) | Accounts not added yet. `bankName` is set when the Item ID is already connected. Saves nothing |
| POST | `/pluggy/connections` | `{ itemId, bankName, accountIds, credentials? }` | `{ id, bankName, accounts: number }` (201) | `bankName` up to 60 characters. An Item ID already connected gains the accounts. Reads their Transactions too; a failure there still answers 201 |
| POST | `/pluggy/sync-all` | — | `{ connections: number }` | Part of "Refresh all". Accounts and Transactions |
| POST | `/pluggy/connections/:id/sync` | — | `{ ok, skipped }` | |
| POST | `/pluggy/check` | — | `{ checked: number }` | Called when the app opens. Refreshes the connections last checked over 6 hours ago |
| POST | `/pluggy/connections/:id/renew` | `{ itemId, choices? }` | `{ bankName, questions: { account: { id, name, mask }, candidates: FoundAccount[] }[] }` | Keeps the accounts and their history after a renewal. With `questions`, nothing was saved: send `choices` (`{ [accountId]: pluggyAccountId \| null }`). 400 for another bank's Item ID, 409 for one in use |
| DELETE | `/pluggy/connections/:id` | — | `{ success }` | Disconnect: keep history |
| POST | `/pluggy/connections/:id/reconnect` | — | `{ success }` | Turns it on and refreshes it |

Refused credentials answer 400, an unknown Item ID or another User's connection 404, and Pluggy being unreachable 502.

---

## Dashboard — `/api/dashboard`

Single payload for the home widget grid. Honors `dashboard_widgets` visibility; omitted widgets are still computed cheaply or skipped.

| Method | Path | Query | Response |
|--------|------|-------|----------|
| GET | `/dashboard` | `?month=YYYY-MM` (default: current UTC month), `?netWorthRange` (`1m`, `3m`, `1y`, or `ytd`; default `1m`) | `{ data: DashboardPayload }` |

```typescript
interface DashboardPayload {
  month: string;          // YYYY-MM
  baseCurrency: string;
  greetingName: string;   // first word of the User's name
  hasAccounts: boolean;   // false: the client shows the Connect an account empty state
  widgets: { id: WidgetId; visible: boolean; order: number }[];
  // Each widget below is null when the User hid it; hidden widgets are not computed.
  budget: {
    hasBudget: boolean;   // false until the month has at least one plan; planned is then 0
    groups: { key: "fixed" | "flexible" | "non_monthly"; planned: number; spent: number; remaining: number }[];
  } | null;
  netWorth: {
    range: "1m" | "3m" | "1y" | "ytd";
    current: number;
    change: number;
    changePercent: number; // 0-1
    series: { date: string; value: number }[];
  } | null;
  spending: {
    total: number;                                 // month to date
    thisMonth: { day: number; amount: number }[];  // running total, through today
    lastMonth: { day: number; amount: number }[];  // running total, whole month
  } | null;
  transactions: TransactionListItem[] | null; // most recent 8
  recurring: {
    remainingDue: number;
    upcoming: RecurringListItem[]; // next 5 active, by nextDate
  } | null;
}
```

- Budget `spent` is net of refunds per budget group (expense categories only), Transfers excluded, Pending counted, in Base currency.
- Spending uses the same gross outflow as Cash Flow `expenses` (Transfers excluded).

---

## Accounts — `/api/accounts`

| Method | Path | Query/Body | Response |
|--------|------|-----------|----------|
| GET | `/accounts` | — | `{ data: Account[] }` |
| GET | `/accounts/net-worth` | `?range=1m\|3m\|1y\|ytd` | `{ data: NetWorthResponse }` |
| GET | `/accounts/:id` | — | `{ data: AccountDetail }` |
| POST | `/accounts` | `{ name, type, displayGroup, currentBalance, creditLimit? }` | `{ data: Account }` | Manual account |
| PATCH | `/accounts/:id` | `{ name?, currentBalance?, creditLimit?, isHidden?, apyBps? (0–100000, null clears), inCashPlan?, inDebtPlan?, debtPriority?, aprBps?, apyBps?, statementCloseDay?, paymentDueDay?, paymentRule?, fixedPayment?, payAheadDays? (0–10, credit only) }` | `{ data: Account }` | Card-term fields and a changed `name` are added to `overriddenFields`, so Plaid syncs keep them. `creditLimit` and other card terms are credit-only (400 elsewhere); non-credit accounts return `creditLimit: null` |
| DELETE | `/accounts/:id` | — | `{ success }` | Manual accounts only |
| GET | `/accounts/:id/statements` | `?periodEnd?` (default latest) | `{ data: StatementPeriod }` | Credit only. Transactions grouped by Statement period |
| POST | `/accounts/:id/statements` | `{ periodStart, periodEnd, statementBalance, minimumPayment?, dueDate? }` | `{ data: CardStatement }` | Manual Statement |
| POST | `/accounts/:id/statement-import/preview` | `{ file }` (OFX/QFX/QBO text, ≤ 1 MB) | `{ data: StatementImportPreview }` (200) | Manual credit only; writes nothing |
| POST | `/accounts/:id/statement-import` | `{ file, statement: { periodStart, periodEnd, statementBalance, minimumPayment, dueDate }, unmatchedFitIds }` | `{ data: StatementImportResult }` (201) | Manual credit only; see Statement import |
| PUT | `/accounts/:id/loan-terms` | `{ principal?, termMonths?, firstPaymentDate?, paymentDay?, scheduledPayment?, extraPayment? }` | `{ data: LoanTerms }` | Loan only |
| GET | `/accounts/:id/amortization` | `?extra=<cents>` | `{ data: Amortization }` | Loan only; computed |
| PUT | `/accounts/:id/card-benefits` | `{ presetKey }` or `{ benefits: CardBenefitsInput }` | `{ data: CardBenefits }` | Credit only; see Credit Cards |
| DELETE | `/accounts/:id/card-benefits` | — | `{ data: null }` | Credit only |

```typescript
interface Account {
  id: string;
  name: string;
  officialName: string | null;
  displayGroup: "cash" | "credit" | "investment" | "loan" | "vehicle" | "other";
  type: string;
  mask: string | null;
  currentBalance: number;
  baseValue: BaseValue | null;     // the balance in Base at the latest rate; null when already in Base
  availableBalance: number | null;
  creditLimit: number | null;      // utilization = current / limit
  isAsset: boolean;
  institutionName: string | null;
  institutionLogo: string | null;
  lastSyncedAt: string | null;
  source: "plaid" | "pluggy" | "manual";
  pluggyConnection: {
    id: string;
    status: string;
    problem: "access_lost" | "refused_credentials" | "not_read" | null;
    accessEndsOn: string | null; // only from 30 days before
  } | null;
  isoCurrencyCode: string;
  isHidden: boolean;
  inCashPlan: boolean;
  inDebtPlan: boolean;
  aprBps: number | null;
  apyBps: number | null;
  sparkline: { date: string; value: number }[]; // last ~30 days, native
  card: CardSummary | null;   // credit only
  loan: LoanTerms | null;     // loan only
  funds: { goalId: string; name: string; balance: number }[]; // host only
  unassigned: number | null;  // host only: balance − sum(funds), native
}

interface BaseValue {
  baseCurrency: string;
  converted: {                     // null when there is no Exchange rate into Base
    amount: number;                // Base cents
    rate: number;                  // native units per 1 Base
    publishedOn: string;           // the day the rate was published
  } | null;
}

interface CardSummary {
  statementCloseDay: number | null;
  paymentDueDay: number | null;
  paymentRule: "statement_balance" | "new_charges" | "minimum" | "fixed";
  fixedPayment: number | null;
  payAheadDays: number;            // CONTEXT: Pay ahead
  latestStatement: CardStatement | null;
  currentPeriodSpend: number;      // native, since latest periodEnd
  projectedInterest: number;       // native, next period
  utilization: number | null;      // 0..1
  overriddenFields: string[];
}

interface CardStatement {
  id: string;
  periodStart: string;
  periodEnd: string;
  statementBalance: number;
  minimumPayment: number | null;
  dueDate: string | null;
  source: "plaid" | "manual" | "import";
}

interface StatementPeriod {
  statement: CardStatement | null; // null = current open period
  periodStart: string;
  periodEnd: string;
  total: number;
  previousPeriodEnd: string | null;
  nextPeriodEnd: string | null;
  transactions: TransactionListItem[]; // client groups by date, like the feed
}

interface LoanTerms {
  principal: number | null;
  termMonths: number | null;
  firstPaymentDate: string | null;
  paymentDay: number | null;
  scheduledPayment: number | null; // stored or computed
  extraPayment: number;
  source: "plaid" | "manual";
}

interface Amortization {
  basePayment: number;
  baseTotalInterest: number;
  basePayoffDate: string;
  scenarios: {                     // extra = 0, 5000, 10000 … 30000, plus ?extra
    extra: number;
    payment: number;
    payoffMonths: number;
    monthsSaved: number;
    totalInterest: number;
    interestSaved: number;
  }[];
  schedule: {                      // for the requested extra (default: stored extraPayment)
    period: number;
    date: string;
    beginningBalance: number;
    payment: number;
    interest: number;
    principal: number;
    extra: number;
    endingBalance: number;
  }[];
}

interface NetWorthResponse {
  current: number;
  change: number;
  changePercent: number;
  series: { date: string; value: number }[];
  assets: { group: string; total: number }[];
  liabilities: { group: string; total: number }[];
  omittedCurrencies?: string[];    // no exchange rate into Base; left out of every total, absent when none
}
```

`GET /accounts` is grouped on the client by `displayGroup`. CSV export of the summary uses `/export/accounts`.

---

### Statement import

A closed Statement's OFX 1.x (SGML: QFX, QBO) or OFX 2.x (XML) file, sent as text. Plaid-linked cards return 403, another User's account 404, a non-credit account 400, and a file that isn't OFX or has no transactions 400 (`"This file isn't an OFX/QFX statement"`, `"This statement has no transactions"`). The preview reads the period from `BANKTRANLIST` `DTSTART`/`DTEND` and the Statement balance from `LEDGERBAL` (its absolute value); OFX has no minimum payment or due date, so those come back `null` for the User to fill in. Line amounts follow `TRNTYPE` (`DEBIT` negative, `CREDIT` positive). Matching, flagging, and the balance update are in `03_DATABASE.md` (`transaction`). The commit re-reads the file and re-matches, leaving the pairs whose line is in `unmatchedFitIds` unpaired: the line is added and the hand-entered row is flagged Not on statement.

```typescript
interface StatementLine { fitId: string; date: string; amount: number; name: string } // native cents

interface StatementImportPreview {
  statement: { periodStart: string; periodEnd: string; statementBalance: number | null; minimumPayment: number | null; dueDate: string | null };
  isMaskMismatch: boolean; // the card has a mask and the file's account number ends differently
  matched: { line: StatementLine; transaction: TransactionListItem }[];
  newLines: StatementLine[];
  notOnStatement: TransactionListItem[];
  alreadyImported: StatementLine[]; // FITIDs this account already stores; skipped
}

interface StatementImportResult { added: number; confirmed: number; notOnStatement: number; statement: CardStatement }
```

## Credit Cards — `/api/credit-cards`

| Method | Path | Query/Body | Response |
|--------|------|-----------|----------|
| GET | `/credit-cards` | — | `{ data: CreditCard[] }` | Visible credit BankAccounts, in the User's saved order, then by name |
| GET | `/credit-cards/presets` | — | `{ data: CardPresetSummary[] }` | Card products kept in the repo |
| PUT | `/credit-cards/order` | `{ accountIds: string[] }` | `{ data: { success: true } }` | Saves the page order; ids not the User's credit cards are ignored |
| PUT | `/accounts/:id/card-benefits` | `{ presetKey }` or `{ benefits: CardBenefitsInput }` | `{ data: CardBenefits }` | Upsert. Exactly one of the two keys |
| DELETE | `/accounts/:id/card-benefits` | — | `{ data: null }` | |

`PUT` and `DELETE` answer 404 for another User's BankAccount and 400 for one that is not credit. An unknown `presetKey` is 400.

Limits: `productName` 1–80 chars; `unitValue` 1–1000 (stored as 100 for `cash_back`); `baseRatePer100` and `ratePer100` 0–10000; at most 20 `earnRules`, 20 `credits`, 30 `perks`; labels 1–60 chars; at most 20 `merchants` per Earn rule or Benefit credit, each 1–60 chars; an Earn rule or Benefit credit needs at least one category or merchant; `cap.amount` and a credit's `amount` are positive; `annualFee` is ≥ 0 or null.

```typescript
type RewardCurrency = "cash_back" | "points" | "miles";
type RewardCategory =
  | "dining" | "groceries" | "gas" | "travel" | "transit"
  | "streaming" | "entertainment" | "drugstores" | "online_shopping" | "other";

interface EarnRule {
  label: string;
  ratePer100: number;              // units per $100: 200 = 2% cash back, 300 = 3 points per dollar
  categories: RewardCategory[];
  merchants: string[];             // case-insensitive whole words or phrases in merchantName ?? name
  cap: { amount: number; period: "month" | "quarter" | "year" } | null; // native cents per calendar period
}

interface BenefitCredit {
  label: string;
  amount: number;                  // native cents per calendar period
  period: "month" | "quarter" | "half_year" | "year";
  categories: RewardCategory[];
  merchants: string[];
}

interface CardBenefitsInput {
  productName: string;
  rewardCurrency: RewardCurrency;
  unitValue: number;               // hundredths of a cent per unit: 125 = 1.25¢
  baseRatePer100: number;
  earnRules: EarnRule[];
  credits: BenefitCredit[];
  perks: { label: string; description: string | null }[];
  annualFee: number | null;        // native cents
}

interface CardBenefits extends CardBenefitsInput {
  presetKey: string | null;        // null when entered through the API
}

interface CardPresetSummary { key: string; issuer: string; productName: string }

interface RewardsPeriod {
  from: string;
  to: string;
  spend: number;                   // native cents, purchases net of refunds, Transfers left out
  units: number;                   // cents for cash back, else points or miles
  value: number;                   // estimated native cents
  byRule: { label: string; ratePer100: number; spend: number; units: number; value: number }[];
}

interface CreditCard {
  id: string;
  name: string;
  officialName: string | null;
  mask: string | null;
  institutionName: string | null;
  institutionLogo: string | null;
  isoCurrencyCode: string;
  currentBalance: number;
  availableCredit: number | null;  // availableBalance, else limit − balance
  creditLimit: number | null;
  utilization: number | null;      // 0..1
  aprBps: number | null;
  billingPeriod: {
    periodStart: string;           // day after the latest Statement closes, else today − 30 days
    closesOn: string | null;       // next statementCloseDay (or the latest close's day), today included
    dueOn: string | null;          // latest Statement dueDate if not past, else next paymentDueDay
    payOn: string | null;          // CONTEXT: Pay date for dueOn
    spend: number;                 // native, charges net of refunds since periodStart
    latestStatement: CardStatement | null;
  };
  benefits: CardBenefits | null;
  rewards: {                       // null until the card has Card benefits
    month: RewardsPeriod;          // first of the month through today
    year: RewardsPeriod;           // January 1 through today
    credits: (BenefitCredit & {    // the calendar period containing today
      periodStart: string;
      periodEnd: string;
      used: number;                // min(amount, net matching spend), never below 0
      remaining: number;
    })[];
  } | null;
}

interface BetterCard {
  accountId: string;
  name: string;
  mask: string | null;
  extraValue: number;              // estimated native cents, always > 0
}
```

**Reward category** of a Transaction comes from `plaidPfcDetailed`, else `plaidPfcPrimary`, else `other`: `FOOD_AND_DRINK_GROCERIES` → groceries; `FOOD_AND_DRINK_BEER_WINE_AND_LIQUOR` → other; other `FOOD_AND_DRINK*` → dining; `TRANSPORTATION_GAS` → gas; other `TRANSPORTATION*` → transit; `TRAVEL*` → travel; `ENTERTAINMENT_TV_AND_MOVIES`, `ENTERTAINMENT_MUSIC_AND_AUDIO` → streaming; other `ENTERTAINMENT*` → entertainment; `MEDICAL_PHARMACIES_AND_SUPPLEMENTS` → drugstores; `GENERAL_MERCHANDISE_ONLINE_MARKETPLACES` → online_shopping; everything else → other. An Earn rule or Benefit credit matches when one of its merchants is in the Transaction's merchant or name, or its categories include the Reward category.

**Rewards earned** count the card's non-Transfer Transactions; spend = −amount, so a refund is negative spend. A purchase earns its highest-rate matching Earn rule; the part under that rule's cap for its calendar period earns the rule rate and the rest the base rate; a purchase no rule matches earns the base rate. A refund subtracts at its best matching rule's rate and gives no cap room back. Per `byRule` line: `units = max(0, round(spend × ratePer100 / 10000))`, `value = round(units × unitValue / 100)`; period totals are the sums of the lines. `byRule` lists only lines with spend, the base rate as "Everything else", by value descending.

**Better card** (`TransactionListItem.betterCard`) is set only for a purchase (amount < 0, not a Transfer) on a credit BankAccount. Candidates are the User's other visible credit BankAccounts with Card benefits in the Transaction's currency. A card's value is `round(round(|amount| × best matching rate / 10000) × unitValue / 100)`, caps ignored; the paying card without Card benefits is worth 0. The highest-value candidate is returned when it beats the paying card by at least 1 cent (ties by name), with `extraValue` the difference.

---

## Transactions — `/api/transactions`

| Method | Path | Query/Body | Response |
|--------|------|-----------|----------|
| GET | `/transactions` | `?cursor&limit&dateFrom&dateTo&accountId&categoryId&countedIn&grouped&search&pending&amountMin&amountMax&sortDir` | `{ data: TransactionListItem[], meta }` |
| GET | `/transactions/:id` | — | `{ data: TransactionDetail }` |
| POST | `/transactions` | `{ name, amount, date, categoryId?, bankAccountId?, notes? }` | `{ data: Transaction }` |
| PATCH | `/transactions/:id` | `{ categoryId?, groupId?, notes?, tags?, name?, merchantName?, amount?, date?, bankAccountId? }` | `{ data: TransactionDetail }` |
| GET | `/transactions/merchants` | — | `{ data: { name, logoUrl }[] }` (most used first) |
| GET | `/transactions/:id/refund-candidates` | — | `{ data: TransactionListItem[] }` |
| PUT | `/transactions/:id/refund` | `{ originalId }` | `{ data: TransactionDetail }` (the refund) |
| DELETE | `/transactions/:id/refund` | — | `{ data: TransactionDetail }` |
| PUT | `/transactions/:id/split` | `{ parts: { categoryId, amount }[] }` (2–50 parts) | `{ data: TransactionDetail }` (the parent part) |
| DELETE | `/transactions/:id/split` | — | `{ data: TransactionDetail }` (the parent, whole again) |
| PATCH | `/transactions/bulk-categorize` | `{ transactionIds: string[], categoryId: string }` | `{ data: { updated: number } }` |
| PATCH | `/transactions/bulk-group` | `{ transactionIds: string[], groupId: string \| null }` | `{ data: { updated: number } }` |
| DELETE | `/transactions/:id` | — | `{ data: { success } }` |
| DELETE | `/transactions/:id/not-on-statement` | — | `{ data: { success } }` | Keep: clears the Not on statement badge |

`limit` default 50, max 200. `nextCursor` is an opaque `(date, id)` key; the feed sorts by date (`sortDir` `desc` default). `accountId` and `categoryId` accept repeated params (multi-select). `amountMin` / `amountMax` compare absolute cents. `search` matches name, merchant, and notes. `categoryId` matches a Transaction's Category or its group. `countedIn` (repeatable) matches only the Category or group it counts under in the Budget, so a grouped Transaction is left out of its own Category. `grouped=true|false` keeps the Transactions in a group, or in none.

**Group:** `groupId` must be one of the User's groups (`isGroup` Categories), and `categoryId` never can be; `null` takes the Transaction out. The Category does not change. New split parts and linked refunds join their original's group.

`amount`, `date`, and `bankAccountId` change only on manual Transactions, and only manual Transactions can be deleted (400 otherwise). `name` and `merchantName` change on any Transaction and are locked against later syncs; a picked merchant takes the logo another Transaction of that merchant already has. Setting `categoryId` locks the Category against later syncs; setting `tags` locks the transfer flag against automatic pairing. Moving a Transaction into a `transfer`-kind Category tags it `transfer`; moving it out of one clears the tag. A Transfer whose Category is Savings Transfer is stored as `savings_transfer`.

**Refund:** `PUT /:id/refund` links a positive Transaction (the refund) to a negative one in the same currency (the expense); the refund takes the expense's Category. Candidates are the expenses from the 120 days up to the refund's date, same merchant first, then the closest amount. Another User's id returns 404.

**Split:** `PUT /:id/split` replaces the parts of a Transaction (`:id` may be any part). Every part is non-zero, has the total's sign, and the parts add up to the original amount to the cent (400 otherwise). The original row keeps the first part; the rest are child rows, so every total stays a plain sum. A split part cannot change name, amount, date, or account until it is unsplit. `DELETE /:id/split` folds the parts back into the parent (400 if not split). Another User's id returns 404.

```typescript
interface TransactionListItem {
  id: string;
  date: string;
  name: string;
  merchantName: string | null;
  merchantLogoUrl: string | null;
  amount: number; // native cents
  isoCurrencyCode: string;
  pending: boolean;
  isManual: boolean;
  tags: string[];
  isSplit: boolean; // true for every part of a split
  isRefund: boolean; // linked as the refund of an expense
  isStatementConfirmed: boolean; // a Statement import matched or added it
  isNotOnStatement: boolean; // a Statement import found no line for this hand-entered row
  parcela: { number: number; count: number } | null; // the bank bills this part on its own
  category: { id: string; name: string; icon: string; color: string } | null;
  group: { id: string; name: string; icon: string; color: string } | null; // it counts under this instead of category
  account: { id: string; name: string; mask: string | null; institutionLogo: string | null } | null;
  betterCard: BetterCard | null; // the User's other card that would have earned more; see Credit Cards
}

interface TransactionDetail extends TransactionListItem {
  notes: string | null;
  plaidPfcPrimary: string | null;
  similar: TransactionListItem[]; // same merchant, recent, other splits' parts left out
  split: {
    parentId: string;
    total: number; // original amount, cents
    parts: { id: string; amount: number; category: { id: string; name: string; icon: string; color: string } | null }[]; // parent first
  } | null;
  refund: { of: TransactionListItem | null; refundedBy: TransactionListItem[] };
}
```

### Rules — `/api/transaction-rules`

| Method | Path | Body | Response |
|--------|------|------|----------|
| GET | `/transaction-rules` | — | `{ data: { id, merchant, amount, category }[] }` |
| POST | `/transaction-rules` | `{ merchant, amount: number \| null, categoryId }` | `{ data: { applied: number } }` |
| DELETE | `/transaction-rules/:id` | — | `{ data: { success } }` |

A rule matches the merchant (or the name when there is none) case-insensitively and, when `amount` is set, the exact native cents. Saving replaces a rule with the same merchant and amount and recategorizes every matching Transaction now, split parts left out. Sync applies rules to Transactions whose Category the User has not picked; an exact-amount rule wins over an any-amount one.

The feed is **date-grouped on the client**. The API returns a flat chronological list.

---

## Retail Sync — `/api/retail`

| Method | Path | Body / Query | Response |
|--------|------|--------------|----------|
| GET | `/retail/accounts` | — | `{ data: RetailAccount[] }` |
| POST | `/retail/accounts` | `{ store, label, accountKey: string \| null }` | `{ data: RetailAccount }`; the same key returns the account that exists |
| PATCH | `/retail/accounts/:id` | `{ label }` (≤ 60) | `{ data: RetailAccount }` |
| PUT | `/retail/accounts/:id/sync-state` | `{ state, error? }` | `{ data: RetailAccount }` |
| DELETE | `/retail/accounts/:id` | — | `{ data: { success } }`; deletes its orders, keeps splits |
| POST | `/retail/accounts/:id/orders` | `{ orders, charges }` | `{ data: { orders, applied, review } }` |
| GET | `/retail/orders` | `?cursor&limit&accountId` | `{ data: RetailOrderListItem[], meta: { nextCursor, limit } }` |
| GET | `/retail/orders/:id` | — | `{ data: RetailOrderDetail }` |
| PATCH | `/retail/items/:id` | `{ categoryId }` | `{ data: { success } }`; remembered for the product, and regroups an applied purchase |
| POST | `/retail/charges/:id/apply` | `{ transactionId?, itemIds?, partId?, replace? }` | `{ data: { success } }`; 409 when the User set the Transaction by hand and `replace` is not `true` |
| POST | `/retail/charges/:id/undo` | — | `{ data: { success } }` |
| POST | `/retail/apply-all` | — | `{ data: { applied, left } }` |
| GET | `/retail/transactions/:id/purchase` | — | `{ data: TransactionPurchase \| null }` |

A batch holds up to 100 orders of up to 200 items and is saved whole or not at all. Unknown fields get a 400, so a name or address cannot be stored by accident. Shapes are in `server/src/retail/retail.types.ts` and `retail.schemas.ts`.

Charge status: `applied`, `review`, `waiting` (no posted Transaction yet), `by_you` (categorized or split by hand), `no_match` (nothing within 14 days), `nothing` (gift card or store credit).

---

## Cash Flow (merged into Forecast Month)

There is no `/api/cash-flow` route. The month view of every in and out lives in `GET /forecast/month` (Forecasting). `CashFlowService` stays inside the server for the Dashboard Spending widget (Transfers excluded, Pending counted, each day's FX rate).

---

## Transfers between currencies

| Method | Path | Body | Response | Notes |
|--------|------|------|----------|-------|
| GET | `/transactions/:id/transfer-candidates` | — | `{ data: TransactionListItem[] }` | Other-currency Transactions moving the other way within 7 days, not yet linked |
| POST | `/transactions/:id/link-transfer` | `{ otherId }` | `{ data: TransactionDetail }` | Both sides become `transfer` (tags locked) and point at each other. 400 for the same currency, account, or sign; 404 for another User's Transaction. An expected One-off within 5% and 7 days of either side is marked done |

`TransactionDetail.linkedTransfer: { id, amount, isoCurrencyCode, effectiveRate } | null`; `effectiveRate` is received ÷ sent.

`TransactionDetail.baseValue: BaseValue | null` is the amount at the Exchange rate of the Transaction's date. It is null in Base, and on a linked Transfer, which shows the rate the User got.

---

## Installment plans

| Method | Path | Body | Response | Notes |
|--------|------|------|----------|-------|
| PUT | `/transactions/:id/installments` | `{ count (2–60), firstMonth: "YYYY-MM", installmentAmount? }` | `{ data: InstallmentPlan }` | Card purchases only (credit BankAccount, negative amount, not a parcela), else 400. Upserts. 404 for another User's Transaction |
| DELETE | `/transactions/:id/installments` | — | `{ data: { success: true } }` | 404 when there is no plan |
| GET | `/accounts/:id/installments` | — | `{ data: InstallmentPlan[] }` | The card's open plans |

```typescript
interface InstallmentPlan {
  transactionId: string; bankAccountId: string; name: string;
  count: number; firstMonth: string; lastMonth: string;
  installmentAmount: number; total: number;  // native cents
  number: number;                            // the installment this month's Statement bills
  left: number;                              // native cents not yet billed after this month
  isoCurrencyCode: string;
}
```

Transaction list items carry `installment: { number, count, installmentAmount, firstMonth, lastMonth } | null`. The Forecast projection bills each future Statement its installments and leaves the rest of the purchase for later Statements.

---

## Categories — `/api/categories`

| Method | Path | Body | Response |
|--------|------|------|----------|
| GET | `/categories` | — | `{ data: Category[] }` |
| POST | `/categories` | `{ name, color?, icon, kind, budgetGroup?, isGroup?, startsOn?, endsOn?, isArchived? }` | `{ data: Category }` |
| PATCH | `/categories/:id` | `{ name?, color?, icon?, kind?, budgetGroup?, isGroup?, startsOn?, endsOn?, isArchived? }` | `{ data: Category }` |
| DELETE | `/categories/:id` | — | `{ success }` |

A new Category without a `color` gets the default Category color the User's Categories use least; charts use it. Category and Goal `icon` is a single emoji (skin tones, ZWJ sequences, and flags allowed); anything else is a 400.

`kind` is `income`, `expense`, or `transfer`; only `expense` Categories have a `budgetGroup`, and `transfer` Categories stay out of the Budget. Every User keeps at least one `transfer` Category (Transfer is re-seeded when none is left). Renaming a category, or changing its `kind` or `budgetGroup`, does the same to its own plan line. Deleting a category reassigns its transactions to Uncategorized and deletes its own plan line. Uncategorized cannot be deleted.

**Groups** (`isGroup`) are `expense` Categories that Transactions join through `groupId`. `startsOn` and `endsOn` (`YYYY-MM-DD`) go together, and only groups take dates or `isArchived` (400 otherwise). Turning a Category into a group moves its Transactions into it, gives them the Category Plaid suggests (else Uncategorized), and deletes its Rules; a group cannot turn back (400). Uncategorized and Savings Transfer cannot be groups. Deleting a group leaves its Transactions in their own Categories.

---

## Budgets — `/api/budgets`

| Method | Path | Query/Body | Response |
|--------|------|-----------|----------|
| GET | `/budgets` | `?year&month` (default: current UTC month) | `{ data: BudgetMonth }` |
| POST | `/budgets` | `{ categoryId, month (YYYY-MM-01), amount }` | `{ data: Budget }` (201) |
| PATCH | `/budgets/:id` | `{ amount }` | `{ data: Budget }` |
| DELETE | `/budgets/:id` | — | `{ data: { success: true } }` |
| POST | `/budgets/copy-previous` | `{ targetMonth (YYYY-MM-01) }` | `{ data: Budget[] }` (201) |
| GET | `/budgets/lines` | `?year&month` (both required) | `{ data: PlanLineMonth[] }` |
| POST | `/budgets/lines/:id/paid` | `{ year, month }` | `{ data: PlanLineMonth \| null }` (201) — Mark paid, no Transaction |
| DELETE | `/budgets/lines/:id/paid` | `?year&month` | `{ data: PlanLineMonth \| null }` — undo Mark paid |

```typescript
interface Budget {
  id: string;
  categoryId: string;
  month: string;  // YYYY-MM-01
  amount: number; // planned, Base currency cents
}

interface BudgetMonth {
  month: string;         // YYYY-MM
  baseCurrency: string;
  leftToBudget: number;  // income planned − expense planned
  groups: {              // always 4, in this order: income, fixed, flexible, non_monthly
    key: "income" | "fixed" | "flexible" | "non_monthly";
    planned: number;     // planned Categories only
    actual: number;      // every Category in the group, planned or not (matches the Dashboard widget)
    remaining: number;
    categories: BudgetCategoryRow[]; // planned Categories only
  }[];
  unbudgeted: BudgetCategoryRow[]; // every Category with no plan this month, biggest actual first
  omittedCurrencies: string[];     // no exchange rate into Base; left out of plans and actuals
}

interface PlanLineMonth {
  lineId: string;        // forecast_row id
  name: string;
  categoryId: string | null;
  group: "income" | "savings" | "fixed" | "flexible" | "non_monthly";
  sectionType: "revenue" | "savings" | "fixed_expense" | "variable_expense";
  dayOfMonth: number | null;
  bankAccountId: string | null;
  isRecurring: boolean;
  cadence: "weekly" | "monthly" | "yearly" | null;
  planned: number;       // Base cents this month
  status: "paid" | "late" | "upcoming" | "spending";
  actual: number;
  remaining: number;     // still to come this month
  dueDate: string | null; // first unpaid scheduled date (dated lines)
  matchedTransactionIds: string[];
  isMarkedPaid: boolean;
}

interface BudgetCategoryRow {
  id: string | null;     // the cell on the Category's own line this month; null when it has none
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  group: "income" | "fixed" | "flexible" | "non_monthly";
  planned: number;
  actual: number;
  remaining: number;
  percentUsed: number;   // actual / planned (0-1+); 0 when nothing is planned
}
```

- Income `remaining` = actual − planned. Expense `remaining` = planned − actual.
- A grouped Transaction counts in its group's `actual`, not its Category's. An archived group is left out of months where it has no plan and no actual, and its lines are not copied forward.
- `actual` is net of refunds per Category, floored at 0, Transfers excluded, Pending counted, converted into Base currency at each day's FX rate (latest rate as fallback).
- `amount` is an integer from 0 to 2,000,000,000 cents. `month` / `targetMonth` must be the first day of a month; anything else returns 400.
- POST on a Category that already has a plan that month replaces its amount (upsert). A `categoryId` the User does not own returns 404; so do PATCH and DELETE on another User's Budget.
- `copy-previous` copies the previous month's plans into Categories with no plan in the target month. Existing plans are kept. Returns only the created rows (`[]` when there was nothing to copy).
- Copy-forward (`budgetCopyForward` in Settings): GET on the current or a later month with no plans copies the latest earlier month that has plans. Past months never auto-fill. No rollover.
- Plan lines (CAP-97): a Category's `planned` is the sum of its plan lines that month (Recurring lines fill months from their cadence). POST / PATCH set the Category's total: its other lines keep their amounts and its own line (named after it, no day) takes the rest, created when missing. An amount below what the other lines plan returns 400. A Budget `id` is that own line's month cell.
- `copy-previous` and copy-forward copy non-Recurring, non-installment lines.
- A line in a currency with no Exchange rate has `planned: 0` and `unconverted: { amount, currency }`, so it still shows in its own currency. `/forecast/sections` rows do the same with `unconverted: { currency, typicalMonthly }`.
- `/budgets/lines` returns every line with an amount (or a Mark paid) that month. Status rules: CONTEXT **Paid** / **Late**; no-day lines read `spending` and share their Category's actual by planned amount. Another User's line id returns 404 on Mark paid.
- Deleting a Category deletes its own line and keeps its other lines with no Category.

---

## Recurring — `/api/recurring`

Recurring bills are plan lines with a cadence (CAP-97); `id` is the line's `forecast_row` id. These routes feed Budget's Recurring filter, Add line, detection, and the Dashboard widget. Mark paid also records that month in `plan_line_payment`.

| Method | Path | Query/Body | Response |
|--------|------|-----------|----------|
| GET | `/recurring` | `?month=YYYY-MM` (default: this month) | `{ data: { month: string; baseCurrency: string; remainingDue: number; paid: number; items: RecurringListItem[]; omittedCurrencies: string[] } }` |
| POST | `/recurring` | `{ merchantName, amount, cadence, nextDate, bankAccountId?, categoryId?, isActive?, isManual? }` | `{ data: RecurringListItem }` |
| PATCH | `/recurring/:id` | `{ amount?, cadence?, nextDate?, isActive? }` | `{ data: RecurringListItem }` |
| POST | `/recurring/:id/skip` | — | `{ data: RecurringListItem }` | Advances `nextDate` one period |
| POST | `/recurring/:id/mark-paid` | `{ date? }` | `{ data: RecurringListItem }` | Sets `lastPaidOn` (default today) and advances `nextDate` one period; no Transaction |
| POST | `/recurring/detect` | — | `{ data: RecurringCandidate[] }` | Suggest from history; stores nothing |
| DELETE | `/recurring/:id` | — | `{ success }` |

```typescript
interface RecurringCandidate {
  merchantName: string;
  merchantLogoUrl: string | null;
  amount: number;            // absolute cents in isoCurrencyCode, an outflow
  isoCurrencyCode: string;   // the BankAccount's currency, else Base
  cadence: "weekly" | "monthly" | "yearly";
  nextDate: string;
  daysUntil: number;         // negative once nextDate has passed
  categoryId: string | null;
  account: { id: string; name: string } | null;
}

interface RecurringListItem extends RecurringCandidate {
  id: string;
  lastPaidOn: string | null;
  isActive: boolean;
  isManual: boolean;         // false when confirmed from detection
}
```

- `items`: active by `nextDate`, then inactive. `remainingDue` (Base) counts every scheduled date of an active item through the end of `month`, overdue ones included; `paid` (Base) sums items whose `lastPaidOn` falls in `month`.
- Detection: outflows from the last 400 days grouped by merchant (`coalesce(merchant_name, name)`, case-insensitive) and BankAccount. A group qualifies across at least two calendar months with every gap fitting one cadence (weekly 6-8 days and 4+ charges, monthly 25-36, yearly 350-380) and every amount within 25% of the median. A pattern that missed two periods is stale. Groups already tracked by a RecurringItem (same merchant, and same BankAccount unless the item has none) are left out.
- Confirm a candidate by POSTing it with `isManual: false`; dismiss it by POSTing with `isActive: false` too, so detection stops suggesting it.
- The logo comes from the latest matching Transaction, never from the body. A `bankAccountId` or `categoryId` the User does not own returns 404; so do PATCH, skip, mark-paid, and DELETE on another User's item.

---

## Goals — `/api/goals`

| Method | Path | Query/Body | Response |
|--------|------|-----------|----------|
| GET | `/goals` | `?type=save_up\|pay_down` | `{ data: { totalCurrent: number; baseCurrency: string; goals: Goal[]; hosts: FundHost[]; omittedCurrencies: string[] } }` | `hosts` lists every Fund host regardless of `type`; an account with no exchange rate into Base is left out of its Goal and named in `omittedCurrencies` |
| POST | `/goals` | `{ name, type, targetAmount, targetDate?, icon?, color?, funding?, hostBankAccountId? }` | `{ data: Goal }` | `funding: "fund"` requires `hostBankAccountId` (visible asset, not in a Goal association) |
| PATCH | `/goals/:id` | `{ name?, targetAmount?, targetDate?, icon?, color?, sortOrder? }` | `{ data: Goal }` |
| PUT | `/goals/:id/accounts` | `{ bankAccountIds: string[] }` | `{ data: Goal }` | Accounts funding only. Save-up: many assets. Pay-down: 0–1 liability. Move if exclusive conflict. Refuse Fund hosts. |
| GET | `/goals/:id/entries` | `?cursor` | `{ data: FundEntry[]; nextCursor }` | Fund only, newest first |
| POST | `/goals/:id/entries` | `{ date, amount, kind, note? }` or `{ transactionId, note? }` | `{ data: FundEntry }` | Manual: deposit/interest > 0, withdrawal < 0. From a Transaction: it must be on the host and in no other entry; date, amount, and kind (by sign) come from it |
| DELETE | `/goals/:id/entries/:entryId` | — | `{ success }` | |
| DELETE | `/goals/:id` | — | `{ success }` |

```typescript
interface Goal {
  id: string;
  name: string;
  type: "save_up" | "pay_down";
  funding: "accounts" | "fund";
  icon: string;
  color: string;
  thumbnailUrl: string | null;
  targetAmount: number;
  currentAmount: number; // computed
  targetDate: string | null;
  status: "on_track" | "at_risk";
  percentComplete: number;
  sortOrder: number;
  accounts: { id: string; name: string; mask: string | null; currentBalance: number; isoCurrencyCode: string }[]; // accounts funding, visible only
  host: { id: string; name: string; isoCurrencyCode: string; unassigned: number } | null; // fund funding
  fundBalance: number | null;        // fund funding: native host cents
  payoffMonth: string | null;        // pay-down: from the Debt plan
}

interface FundHost {
  id: string;
  name: string;
  isoCurrencyCode: string;
  balance: number;                   // native
  unassigned: number;                // balance − sum(funds), native
  funds: { goalId: string; name: string; balance: number }[];
}

interface FundEntry {
  id: string;
  date: string;
  amount: number;          // native host cents, signed
  kind: "deposit" | "withdrawal" | "interest";
  transactionId: string | null;
  note: string | null;
  balanceAfter: number;    // computed running Fund balance
}
```

The Transaction drawer's "Assign to Fund" calls `POST /goals/:id/entries` with `transactionId`. `GET /transactions/:id` returns `fundEntry: { id, goalId, goalName } | null` for the deposit or withdrawal made from it.

Errors: 400 for invalid bodies, a Fund with no host, `fund` on a pay-down Goal, associating a hidden, wrong-side, or host BankAccount, a second pay-down liability, entries on an accounts Goal, and a Transaction off the host or already used. 404 for another User's Goal, BankAccount, or Transaction. `payoffMonth` (pay-down) is the associated liability's payoff month from the Debt plan (24-month horizon); null when it is not paid off within it.

---

## Investments — `/api/investments`

Thin read over visible accounts in `displayGroup = investment`. Hidden ones are left out.

| Method | Path | Query | Response |
|--------|------|-------|----------|
| GET | `/investments` | `?range=1m\|3m\|1y` (default `1m`; anything else → 400) | `{ data: InvestmentsResponse }` |

```typescript
interface InvestmentsResponse {
  range: "1m" | "3m" | "1y";
  baseCurrency: string;
  total: number;          // Base cents, sum of current balances
  change: number;         // Base cents moved since the range start
  changePercent: number;  // change / start total (0 when the start total is 0)
  allocation: { accountId: string; name: string; value: number }[]; // Base cents, largest first
  accounts: (Account & {
    value: number | null; // current balance in Base cents; null when no FX rate
    change: number;       // native cents since the range start
  })[];                   // largest first; `sparkline` covers the range (native, daily)
  omittedCurrencies: string[];
  remittance: {                         // another currency's ledger below its buffer; else null
    short: number; rate: number;        // ledger cents short; ledger per 1 Base (latest rate)
    fixedFee: number; feeBps: number;   // Remittance cost
    send: number; receive: number;      // Base cents to send (rounded up to the unit), ledger cents received
    sendDate: string; arrivalDate: string;
  } | null;
}
```

The range starts 29 / 89 / 364 days before today. An account's start balance is its last snapshot on or before that day, else its earliest snapshot in the range, else its current balance (no history = no change). No trade or holdings endpoints.

---

## Reports — `/api/reports`

Every route takes `?dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD` (required, real dates, 1970–2100, `dateFrom ≤ dateTo`, at most 5 years; otherwise 400). Totals are Base cents, converted at each day's Exchange rate; a currency with no rate is left out and listed in `omittedCurrencies`. Transfers are excluded, Pending counts.

| Method | Path | Extra query | Response |
|--------|------|-------------|----------|
| GET | `/reports/spending-by-category` | — | `{ data: { baseCurrency, omittedCurrencies, categories: (CategoryTotal & { group: "fixed" \| "flexible" \| "non_monthly" })[], income: CategoryTotal[] } }` |
| GET | `/reports/top-categories` | `limit=1..20` (default 5) | `{ data: { baseCurrency, omittedCurrencies, categories: CategoryTotal[] } }`, first `limit` rows |
| GET | `/reports/income-vs-expenses` | — | `{ data: { baseCurrency, omittedCurrencies, months: { month, income, expenses }[] } }` |
| GET | `/reports/cash-flow-trend` | — | `{ data: { baseCurrency, omittedCurrencies, months: { month, net }[] } }` |
| GET | `/reports/balance-history` | `accountId?` (owned, else 404) | `{ data: BalanceHistory }` |

```typescript
interface CategoryTotal {
  categoryId: string;
  categoryName: string;
  color: string;
  icon: string;
  total: number; // spend net of refunds, > 0
}

interface BalanceHistory {
  baseCurrency: string;
  omittedCurrencies: string[];
  accounts: { accountId: string; name: string; isAsset: boolean }[];
  points: { date: string; accountId: string; balance: number }[]; // by date
}
```

- **Spending / top categories** follow Budget actuals: expense-kind Categories, net of refunds, Categories that net to ≤ 0 are left out, largest first. A grouped Transaction counts under its group. `income` lists income-kind Categories by the same rules, so it can differ from Income vs expenses, which counts refunds as income.
- **Income vs expenses / cash-flow trend** follow Cash Flow: a positive amount is income, a negative one is an expense. One row per `YYYY-MM` the range touches (zeros included); partial months count only the days in range. `net = income − expenses`.
- **Balance history**: visible BankAccounts (or the one `accountId`, hidden or not), one point per day from `account_balance_snapshot`, carried forward from the latest snapshot on or before that day; days before an account's first snapshot are left out. Converted at the latest rate. Liabilities read as the amount owed.

Click-through uses `GET /transactions` with `countedIn` + date filters in a drawer — no separate modal payload.

---

## Forecast — `/api/forecast`

### Sections

| Method | Path | Body | Response |
|--------|------|------|----------|
| GET | `/forecast/sections` | `?year` | `{ data: ForecastSectionFull[] }` |
| POST | `/forecast/sections` | `{ name, type }` | `{ data: ForecastSection }` |
| PATCH | `/forecast/sections/:id` | `{ name?, sortOrder? }` | `{ data: ForecastSection }` |
| DELETE | `/forecast/sections/:id` | — | `{ success }` |

### Rows

| Method | Path | Body | Response |
|--------|------|------|----------|
| POST | `/forecast/rows` | `{ sectionId, name, dayOfMonth?, defaultAmount?, categoryId?, recurringItemId?, bankAccountId?, goalId? }` | `{ data: ForecastRow }` | `recurringItemId` is a Recurring line's id (CAP-97); the line reads that merchant's Actuals |
| PATCH | `/forecast/rows/:id` | `{ name?, dayOfMonth?, sortOrder?, categoryId?, recurringItemId?, bankAccountId?, goalId?, installments?: { count (1–600), firstMonth: "YYYY-MM" } \| null }` | `{ data: ForecastRow }` | `bankAccountId` null = Operating cash; `goalId` savings rows only, must be a Fund. Setting `installments` clears Plan amounts after the last installment month; the row's DTO carries `installments: { count, firstMonth, lastMonth } \| null`. Amounts after the last month are ignored on PUT amounts |
| PUT | `/forecast/rows/:id/amounts` | `{ year, amounts: Record<number, number>, copyToAll?: boolean }` | `{ data: ForecastRow }` |
| DELETE | `/forecast/rows/:id` | — | `{ success }` |

`amounts` is month (1-12) → cents. The drawer sends this instead of per-cell PUTs. `copyToAll` writes the same amount to every month.

### One-offs

| Method | Path | Body | Response |
|--------|------|------|----------|
| GET | `/forecast/one-offs` | `?year&status?` | `{ data: OneOff[] }` |
| POST | `/forecast/one-offs` | `{ sectionId, name, date, amount, bankAccountId?, categoryId?, goalId? }` | `{ data: OneOff }` |
| PATCH | `/forecast/one-offs/:id` | `{ name?, date?, amount?, bankAccountId?, categoryId?, goalId?, status?, matchedTransactionId? }` | `{ data: OneOff }` |
| DELETE | `/forecast/one-offs/:id` | — | `{ success }` |

```typescript
interface OneOff {
  id: string;
  sectionId: string;
  name: string;
  date: string;
  amount: number;           // Base cents, signed
  bankAccountId: string | null;
  categoryId: string | null;
  goalId: string | null;
  status: "expected" | "done" | "cancelled";
  matchedTransactionId: string | null;
}
```

### Full Year Response

```typescript
interface ForecastSectionFull {
  id: string;
  name: string;
  type: "revenue" | "savings" | "fixed_expense" | "variable_expense";
  rows: {
    id: string;
    name: string;
    dayOfMonth: number | null;
    categoryId: string | null;
    recurringItemId: string | null;
    bankAccountId: string | null;   // pay-from; null = Operating cash
    goalId: string | null;          // Fund target (savings rows)
    countedInDebt: boolean;         // F12.25: excluded from totals and the projection
    typicalMonthly: number;
    sparkline: number[]; // 12 plan values
    cells: Record<number, { plan: number; actual: number | null }>;
  }[];
  oneOffs: OneOff[];
  totals: Record<number, number>;
}

// Computed Debt section, returned alongside the stored sections
interface ForecastDebtSection {
  type: "debt";
  rows: {
    bankAccountId: string;
    name: string;
    kind: "card_payment" | "loan_payment";
    cells: Record<number, { scheduled: number; payback: number; actual: number | null }>;
  }[];
  totals: Record<number, number>;
}
```

### Summary

| Method | Path | Query | Response |
|--------|------|-------|----------|
| GET | `/forecast/summary` | `?year` | `{ data: ForecastSummary }` |

```typescript
interface ForecastSummary {
  cashFlow: Record<number, number>;
  operatingCash: Record<number, number>;     // month-end
  lowPoint: Record<number, { date: string; value: number }>;
  shortfalls: { date: string; short: number }[];
  creditCardTotal: Record<number, number>;
  savingsTotal: Record<number, number>;      // includes Funds and APY growth
  fixedExpensesTotal: Record<number, number>;
  variableExpensesTotal: Record<number, number>;
  debtPaymentsTotal: Record<number, number>; // scheduled + Payback
  paybackTotal: Record<number, number>;
  debtTotal: Record<number, number>;
  projectedBalanceSeries: { month: number; value: number }[];
  omittedCurrencies: string[];               // no exchange rate into Base; left out of every total
}
```

### Month (daily projection)

| Method | Path | Query | Response |
|--------|------|-------|----------|
| GET | `/forecast/month` | `?year&month&currency?` (ISO code; default the first Operating cash currency, Base first) | `{ data: ForecastMonth }` |

```typescript
interface ForecastMonth {
  baseCurrency: string;
  currency: string;                     // the ledger's Money: every amount below is in it, unconverted
  operatingCurrencies: string[];        // currencies with Operating cash; more than one = a switch
  safetyBuffer: number;
  openingBalance: number;               // Operating cash at the end of the day before the month
  closingBalance: number;               // equals the next month's openingBalance
  series: { date: string; value: number; projected: boolean }[]; // one end-of-day point per day
  lowPoint: { date: string; value: number };
  shortfalls: { date: string; short: number }[];
  totals: { inActual: number; inPlanned: number; outActual: number; outPlanned: number };
  days: {                               // only dates with at least one line
    date: string;
    in: number;
    out: number;
    net: number;
    balanceAfter: number;
    isProjected: boolean;               // after today
    lines: (                            // display order; balanceAfter = previous line's + amount
      | { source: "transaction"; transactionId: string; name: string; amount: number;
          bankAccountId: string; isPending: boolean; categoryId: string; balanceAfter: number }
      | { source: "plan"; kind: "revenue" | "fixed" | "variable" | "savings" | "one_off" | "card_payment" | "loan_payment" | "payback";
          name: string; amount: number; sourceId: string | null;
          split?: { bankAccountId: string; name: string; amount: number }[]; balanceAfter: number }
    )[];
  }[];
  cardsMissingDueDate: { bankAccountId: string; name: string }[]; // owe Money, no due day or Statement due date
  omittedCurrencies: string[];
}
```

Operating cash only. Through today the lines are posted and pending Transactions on Operating cash BankAccounts (split parts folded into their Transaction, latest rate into Base); Transfers count because they move Operating cash, except a Transfer whose two sides both sit on Operating cash, which is left out. After today the lines are projection items that move Operating cash (card-paid items and zero amounts left out). Past balances walk back from today's Operating cash, so `openingBalance + Σ net = closingBalance`.

A card's projected payment lands on its Pay date (the due date unless the card has Pay ahead days; the line then carries `dueDate`) and is reduced by the payments into the card (Transfers) dated after the latest Statement closed and on or before today. A card that owes Money with no due day and no Statement due date projects no payment and is listed in `cardsMissingDueDate`.

| POST | `/forecast/remittances` | `{ currency, send, sendDate, arrivalDate }` | `{ data: OneOff[] }` | Plans a transfer to another currency's Operating cash: a Base One-off out (fixed expense section) and a One-off in on the other currency's first Operating cash account, at the latest rate after the Remittance cost. 400 for Base or a currency without Operating cash |

### Debt plan

| Method | Path | Body / Query | Response |
|--------|------|------|----------|
| GET | `/forecast/debt` | `?months=24` | `{ data: DebtPlan }` |
| PUT | `/forecast/debt/order` | `{ bankAccountIds: string[] }` | `{ data: DebtPlan }` | Sets `debt_priority` and switches strategy to `custom` |

```typescript
interface DebtPlan {
  strategy: "avalanche" | "snowball" | "custom";
  safetyBuffer: number;
  paybackDay: number | null;
  totalDebt: number;                 // Base
  debtFreeMonth: string | null;      // YYYY-MM, null if never within range
  projectedInterest12m: number;
  utilization: number | null;
  liabilities: {
    account: Account;
    share: number;                   // balance / totalDebt
    scheduledPayment: number;        // this month, Base
    payback: number;                 // this month, Base
    projectedInterest: number;       // next period, Base
    payoffMonth: string | null;
  }[];
  series: { month: string; balances: Record<string, number>; payback: number }[];
}
```

| GET | `/forecast/debt/section` | `?year` | `{ data: ForecastDebtSection }` | The Year tab's read-only Debt section, kept apart from `/forecast/sections` so that list stays the stored sections |

`DebtPlan` also returns `notInPlan: { account }[]` (liabilities with "in debt plan" off) and `baseCurrency`.

Projection assumptions the engine makes where Plaid gives nothing:
- A card with no due day (and no Statement due date) has no scheduled payment; it only grows and takes Payback.
- With only a due day known, the Statement closes 25 days before it.
- A future Statement's minimum is 1% of the balance plus that period's interest, at least $25, never more than the balance. The latest Statement uses its real minimum.
- For the latest Statement, `new_charges` pays the full Statement (its period spend is unknown).
- Payback's window ends the day before the next revenue item or positive One-off; with none in range, it runs to the end of the range.

Engine rules are PRD F12.14–F12.19. One service (`ProjectionService`) computes the day-by-day run; `summary`, `month`, `sections` (Debt section), and `debt` all read it, so numbers always agree.

---

## Settings — `/api/settings`

| Method | Path | Body | Response |
|--------|------|------|----------|
| GET | `/settings` | — | `{ data: UserSettings }` |
| PATCH | `/settings` | `{ currency?, dashboardWidgets?, budgetCopyForward?, safetyBuffer?, safetyBuffers?, remittanceFixedFee?, remittanceFeeBps?, paybackDay?, debtStrategy? }` | `{ data: UserSettings }` |

- `currency` (official ISO code, uppercase), `dashboardWidgets`, `budgetCopyForward`, `safetyBuffer` (Base cents, 0 or more), `safetyBuffers` (`{ [ISO code]: cents }`, merged into the stored ones), `remittanceFixedFee` (Base cents), `remittanceFeeBps` (0–10000), `paybackDay` (1-31, null = last day), `debtStrategy`. Unknown keys return 400.
- `dashboardWidgets` is normalized on save and read: unknown ids and duplicates are rejected or dropped, missing widgets are appended visible, and `order` is renumbered from 0.

---

## Billing — `/api/billing`

| Method | Path | Body | Response | Notes |
|--------|------|------|----------|-------|
| GET | `/billing` | — | `{ data: { status, priceId, stripeCustomerId } }` | Null IDs until Stripe retry succeeds |
| POST | `/billing/webhook` | Stripe payload | 200 | No auth — verify signature |

V1: Free $0 Subscription. No Checkout. Customer Portal and paid Prices are later.

---

## Export — `/api/export`

| Method | Path | Query | Response |
|--------|------|-------|----------|
| GET | `/export/transactions` | `?dateFrom&dateTo&format=csv` | CSV file download; the last column is the group |
| GET | `/export/accounts` | `?format=csv` | CSV of accounts + asset/liability totals; a last line names currencies left out for having no exchange rate |

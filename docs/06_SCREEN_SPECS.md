# Screen Specifications — Money Airport

All screens share: collapsible **left sidebar** + **main content** (cards, grouped lists, charts) + **optional right summary panel**. Create/edit/detail open in a **right drawer**. The main layout never becomes a spreadsheet.

Visual language: white cards, soft gray borders, rounded corners. Orange primary CTAs and active tabs. Green = on track / income / positive change. Red = over budget / overage.

---

## Layout Shell

```
┌────────────┬─────────────────────────────────────────────┬──────────────┐
│            │  🔍  🔔  ⚙  ☰     Title   tabs    [actions] [+] │              │
│  Logo      ├─────────────────────────────────────────────┤  Optional    │
│            │                                             │  right       │
│  Dashboard │           Main: cards / lists / charts      │  summary     │
│  Accounts  │                                             │  (Accounts,  │
│  Cr. Cards │                                             │   Budget,    │
│  Transact. │                                             │   Goals)     │
│  Reports   │                                             │              │
│  Budget    │                                             │              │
│  Recurring │                                             │              │
│  Goals     │                                             │              │
│  Invest.   │                                             │              │
│  Forecast  │                                             │              │
│  ────────  │                                             │              │
│  Free      │                                             │              │
│  Profile   │                                             │              │
└────────────┴─────────────────────────────────────────────┴──────────────┘
```

- Sidebar: 168px. Collapses to icon-only (64px). Active item: tinted background + accent border.
- Top chrome: search, notifications, settings gear, sidebar toggle. Settings is **not** a primary nav item.
- Right panel: ~320px. Present on Accounts, Budget, Goals. Hidden on Dashboard, Credit Cards, Transactions, Reports, Recurring, Investments, Forecasting.
- Drawers: ~400–480px Sheet from the right. Do not cover the left nav. One at a time.
- No dense cell grids, click-to-edit cells, or column-letter headers.

---

## S1 — Dashboard

**Route:** `/` (default home)

### Layout

```
┌──────────────────────────────────────────────────────────────┐
│  Good evening, Gabriel!                      [Customize]     │
├─────────────────────────────┬────────────────────────────────┤
│  Budget (Aug)               │  Spending  $3,057              │
│  Fixed    ████░░  $1,678/$1,974 │  this month vs last (line)    │
│  Flexible ██░░░░  $914/$3,100   │                                │
│  Non-Mo.  ██████  $466/$25  │                                │
│  Net Worth  -$13,405        │  Transactions (most recent)    │
│  +$2,225 (14.2%)  [1 month] │  logo  Joe Coffee    -$4.75    │
│  [area chart]               │  …                             │
│                             │  Recurring  $702 remaining     │
│                             │  Citi  Every month  in 15d     │
└─────────────────────────────┴────────────────────────────────┘
```

### Behavior

- Page title stays **Dashboard** (every screen's h1 matches its nav label); the greeting sits under it, by local time of day.
- **Customize** toggles widget visibility and order (persisted in settings, for each login on its own).
- **Person picker** in the header (see S4). Spending and Transactions follow it, and the Transactions link keeps the person. Budget reads "$180 of $420 household" per group, with the bar on the household's numbers. Net worth and Recurring stay the household's and carry a **Household** tag while someone is picked.
- Two columns on ≥1280px; single column below. Wide screens stack widgets in two independent columns (1st, 3rd, 5th left; 2nd, 4th right) so tall widgets leave no gaps.
- Budget widget before Budgets exist: spent per group, empty bars, and a **Set up a budget** link. Recurring widget: "No recurring bills yet." until the User has an active RecurringItem.
- Recent transaction rows open the transaction drawer.
- Widget headers deep-link to the full screen (Budget → `/budget`, etc.).
- Default widgets: Budget, Net Worth, Spending, Transactions, Recurring.
- Credit Score widget is not rendered unless a bureau partner is connected.
- Empty state if no accounts: illustration + **Connect an account**.

---

## S2 — Cash Flow (merged into Forecasting → Month)

`/cash-flow` redirects to `/forecast?tab=month` and keeps `?month=YYYY-MM`. The Month tab (see Forecasting) holds the in/out chart, the running balance, and every Transaction of the month.

## S3 — Accounts

**Route:** `/accounts`

### Layout

```
┌────────────────────────────────────────────┬─────────────────┐
│  Accounts     [Filters] [Refresh all] [+ Add account]        │
│  NET WORTH  -$13,404.66   +$2,225 (14.2%)  [1 month ▾]       │
│  [line chart]                                                │
│                                            │  Totals | %     │
│  Cash                            $485  ↓   │  Assets $11,227 │
│  ▾ Rewards Checking  spark  $412  9h ago   │  ████ vehicles  │
│  Credit Cards                    $4,200    │  Liab. $24,631  │
│  ▾ Apple Card  util+spark  $2,100  9h ago  │  [Download CSV] │
└────────────────────────────────────────────┴─────────────────┘
```

### Behavior

- Hero: net worth KPI + change + chart. Timeframe dropdown.
- Collapsible groups by `displayGroup`. Header shows group total and period change.
- Row: institution logo, name + last 4, type, sparkline, balance (native), last updated. Credit rows include a utilization bar.
- Click row → account drawer (balance history sparkline, recent transactions). The drawer adds a section by type:
  - **Credit:** limit / available / utilization bar; last Statement card (balance, minimum, due date countdown); current period spend; APR and Projected interest; Payment rule select; **Statement periods** list with `◀ Dec 12 – Jan 11 · due Feb 5 ▶` navigator, period total, date-grouped charges. Card terms edit inline in the drawer form; Plaid-filled fields show a "from bank" hint until overridden. **+ Statement** for manual entry.
  - **Loan:** Loan terms form; base payment, payoff date, total interest; **View payoff** goes to the Debt tab, where the loan card opens the loan payoff drawer (S10 Debt).
  - **Savings / investment:** APY field. Fund hosts list Funds + Unassigned (warning style if negative).
  - **All cash:** "In cash plan" toggle. **All liabilities:** "In debt plan" toggle.
- The drawer has **Usual person** when the household has two or more people. After it is set, **Mark N past Transactions** offers to mark the account's Shared ones.
- **+ Add account:** Plaid Link or manual account form in a drawer. Members of a household see only the manual form, and no Disconnect or Reconnect.
- **Refresh all** calls `/plaid/sync-all`.
- Right panel: Assets vs Liabilities stacked bars; Totals / Percent toggle.

---

## S4 — Transactions

**Route:** `/transactions`

### Layout

```
┌──────────────────────────────────────────────────────────────┐
│  Transactions   All | Receipts | Retail Sync                 │
│                 [Search] [Date] [Filters]            [+ Add] │
│  [All transactions ▾]          [Edit multiple] [Sort] [Cols] │
│                                                              │
│  August 13, 2026                                  $241.73    │
│  logo  Joe Coffee   🍽 Restaurants   Amex …1007    -$4.75  > │
│  logo  Google       💼 Fees          Apple Card     +$0.59  > │
└──────────────────────────────────────────────────────────────┘
```

### Behavior

- Sub-tabs: **All** (default). Receipts and Retail Sync are empty states in V1.
- Date-grouped feed. Date header shows that day's net. Infinite/virtual scroll.
- Row: merchant logo + name; category icon + label; account logo + name; amount; chevron. Pending badge when `pending`; Split badge on every part of a split; the group's name as a badge when it is in one.
- Every category picker (feed row, transaction drawer, add form, bulk assign) is searchable: typing narrows the list by name.
- Spend in default text; income/credits green with `+`.
- Click row → **transaction drawer** (category select, **Group** select with **New group…**, notes, similar transactions, **This is a transfer** toggle, **Split**).
- **Split:** **Split transaction** opens rows of Category + amount (starts with the current Category and full amount, plus an empty row). **Add part** adds a row pre-filled with what is left. A status line shows "Left $x", "Over by $x", or "Adds up"; **Save split** stays disabled until every row has a Category and the parts add up to the total. A split shows its parts in the drawer; **Edit split** reopens the editor with **Unsplit**. A split manual Transaction hides name, amount, date, and account until unsplit.
- Search (300ms debounce). Filters: account multi, category multi, amount, pending. All in URL search params.
- **Person** (only with two or more people): a select in the transaction drawer, the add form, **Edit multiple**, and each split part. The feed row shows the person's initial, with nothing for Shared.
- **Person picker** in the toolbar: Everyone, Shared, and each person, in the URL as `?person=`. It counts in the Filters number and Clear filters resets it. A person who is not in the household falls back to Everyone. With nothing to show: "Nothing marked to Ana here." with **Show everyone**.
- **Edit multiple:** checkboxes → drawer that sets a category, a group, a person, or any mix. While selecting, a click anywhere on a row selects it.
- **Columns:** show/hide category and account.
- **+ Add** → add-transaction drawer.
- Category manager from Filters gear or Settings.

---

## S5 — Reports

**Route:** `/reports`

### Layout

```
┌──────────────────────────────────────────────────────────────┐
│  Reports     Date range: [This Month ▾]                      │
├──────────────────────────────────────────────────────────────┤
│  Spending by category (Sankey)                               │
│  Income categories → total → budget groups → categories      │
├────────────────────┬────────────────────┬────────────────────┤
│  Income vs         │  Top categories    │  Net cash flow     │
│  expenses (bars)   │  (icons)           │  (line)            │
├────────────────────┴────────────────────┴────────────────────┤
│  Account balances over time (multi-series line)              │
└──────────────────────────────────────────────────────────────┘
```

### Behavior

- Presets: This Month (default), Last 3 Months, YTD, Last Year, Custom (From / To date inputs). In the URL: `?range=this_month|last_3_months|ytd|last_year|custom&from=YYYY-MM-DD&to=YYYY-MM-DD`. Presets are calendar ranges from the User's local date; a custom range with bad dates falls back to This Month.
- Cards: **Spending by category** (full-width Sankey: income Categories → Income → budget groups → Categories, each labelled with amount and %; unspent income leaves as "Left over"; when spending is higher the middle bar is Spending and the gap enters as "Over income"; scrolls sideways inside its card on narrow screens), **Income vs expenses** (grouped bars per month), **Top categories** (top 5 ranked, icon + bar), **Net cash flow** (line per month), **Account balances over time** (one line per visible BankAccount, full width).
- **Person picker** next to the range (see S4). Every card and its drawer follow it except **Account balances over time**, which carries a **Household** tag while someone is picked.
- Charts first. Ranked lists with category icons — no monthly comparison spreadsheet.
- Click a category (its bar or band in the Sankey, or a Top categories row) → right drawer titled with the Category, feed filtered to it and the range. Click a month (bar, line point, or month label) → drawer titled with the month, feed for that month's days in range. The balance chart is not clickable. A feed row opens the Transaction drawer; closing it returns to the report drawer.
- Each card: "Loading…", its own empty line ("No spending in this range.", "No transactions in this range.", "No balance history in this range."), or "Could not load this report.". Currencies with no FX rate are listed under the card.
- Recharts; category colors; orange accent; `--chart-1…6` series inks. The three middle cards share a row from `desk` up; one column below.

---

## S6 — Budget

**Route:** `/budget`

### Layout

```
┌────────────────────────────────────────────┬─────────────────┐
│  ◀ August 2026 ▶   Today  Month  Year  Decade     [⚙]        │
│                                            │  $1,201 Left    │
│  Income                                    │  to budget      │
│  ▾ G Paycheck     ██░   Planned  Actual  Rem │  Summary|Inc|Exp│
│  Expenses                                  │  Fixed   ██░    │
│  ▾ Fixed                                   │  Flexible ██░   │
│    Rent           ███   $1,500  $1,503  -$3│  Non-Mo. ████   │
│  ▾ Flexible                                │                 │
│    Groceries      ██░   $600    $432    $168│                 │
│    Dining         ░░░   $0      $50     -$50│                 │
└────────────────────────────────────────────┴─────────────────┘
```

### Behavior

- Default view: Month. Year/Decade are rolled-up read-only summaries in V1; Today highlights current-day spend. **Shipped so far: Month only** (`?month=YYYY-MM` in the URL); Today / Year / Decade are a follow-up.
- Groups: Income; Expenses → Fixed, Flexible, Non-Monthly. Expand/collapse.
- Rows: icon + name, thin progress bar (green under / red over), Planned, Actual, Remaining. Remaining red when negative.
- Income below plan stays grey while the month is open, and turns red once the month ends or one of the Category's lines is Late. The Income header is red when any of its rows is.
- Group headers roll up totals.
- **Planned** is an inline field in the row: money at rest, a plain number selected on focus; Enter or blur saves, Escape reverts, a failed save reverts with an error toast. An amount below what the Category's other lines plan is refused.
- Click the rest of the row → drawer titled with the Category: only that month's Transactions in it ("No transactions this month." when empty). A Transaction opens its drawer; closing it returns to the list.
- **Categories** are managed in place: **+** on a group header adds one to that group; **⋯** on a row (shown on hover, always on touch) has **Edit** and **Delete**. Create and Edit open a small popover next to the button with icon, name, kind, and budget group; Delete asks first. Uncategorized has no Delete. Each shows a toast.
- **Groups** are rows in their section like Categories, created with Kind **Group**: optional Starts and Ends, and **Archived** when editing. Creating one with dates opens **Add to {group}**: the Transactions from those days that are in no group (Transfers left out), none selected, with **Select all** and **Add N transactions** (toast "Added N transactions to {group}"). **⋯ → Add transactions** opens it again. Turning an existing Category into a group explains what changes first.
- Settings gear: copy from previous month, copy-forward preference. No rollover.
- Groups list every Category by name. One with no plan this month shows Planned $0.00 and takes a first plan in place. Group header Actual counts unplanned spend too.
- Copying and the copy-forward toggle each show a toast.
- Right panel: large left-to-budget callout; tabs Summary / Income / Expenses; group progress bars (same as Dashboard widget).
- **Plan lines** (CAP-57): a Category's Planned is the sum of its lines this month. The All lines view does not list them; Recurring lines show in the Recurring filter and every line in Forecasting. A line shows name, day ("10th"), a Recurring badge with cadence, a status badge (Paid green, Late red, Upcoming grey, "$150 of $400 spent" for no-day lines), and planned.
- **Add line** (header button) → drawer: Name, Category, Amount, Day of month (optional), Paid from (Operating cash or a cash/credit account), Recurring checkbox → cadence, or "Every month of {year}" → toast "{name} added".
- Line click → drawer: Status, Planned (edits this month), Paid so far, Still to come; **Mark paid** / **Undo mark paid**, **Skip this month** (amount 0 this month only), **Delete line** (confirm). Each shows a toast.
- **Person picker** in the toolbar (see S4), hidden in the Recurring filter. With a person picked, Actual becomes "Ana spent" ("Ana received" for Income) and reads "$180.00 of $420.00 household"; Planned, Remaining, the bar, and its color stay the household's. Clicking a row lists only that person's Transactions.
- Toolbar: **All lines | Recurring** (`?filter=recurring`). Recurring shows only Recurring lines by day with the month's total, and a banner "Found N recurring charges" with **Add as Recurring line** (toast "{name} added as Recurring") or Dismiss. Empty: "No recurring bills this month" with Add line.

---

## S7 — Recurring (folded into Budget)

**Route:** `/recurring` redirects to `/budget?filter=recurring` (keeps `?month`). Recurring is a label on Budget's plan lines (S6); the sidebar has no Recurring link. The Dashboard Recurring widget links to the filter.

---

## S8 — Goals

**Route:** `/goals`

### Layout

```
┌────────────────────────────────────────────┬─────────────────┐
│  Goals   Save up | Pay down                                  │
│          [Manage] [Edit accounts]               [+ Add goal] │
│  Save up                                      $101.86        │
│  [img] Emergency fund  At risk  Jul 2027  $96.57             │
│        █░░░░░░░░░░░░░░░░░░░░░░░░  1% of $10,000              │
│  [img] Vacation        Dec 2027            $5.29             │
│                                            │  Ally  $2,000   │
│                                            │  HYSA  $800     │
│                                            │  [Edit accounts]│
└────────────────────────────────────────────┴─────────────────┘
```

### Behavior

- Sub-tabs: Save up (default), Pay down.
- Goal cards: thumbnail, name, status badge, target date, current amount, progress bar, `% of $target`.
- **+ Add goal** / card click → goal drawer. Create allowed with zero BankAccounts (progress $0).
- **Edit accounts** → associate BankAccounts (save-up: many assets; pay-down: 0 or 1 liability). Moving an account off another Goal shows a toast.
- Goal drawer has a **Funding** choice for save-up: Accounts (default) or Fund (pick a host BankAccount). Fund cards show a small "in {host}" label.
- Fund card click → Fund drawer: balance, target, date-grouped Fund entries (deposit / withdrawal / interest) with balance after each date, **+ Entry**.
- Right panel: associated BankAccount balances; for each Fund host, its Funds and **Unassigned** (warning if negative). **Edit accounts** primary CTA. No Allocate funds.
- Pay down tab: each card shows the payoff month from the Debt plan and a link **See debt plan** → `/forecast?tab=debt`.

**Shipped in 7a:**
- The tab lives in the URL (`?tab=pay_down`); **Edit accounts** opens with `?edit=accounts` from the header or the right panel.
- Cards show a Category-style icon and color instead of a thumbnail. Status shows only when a target date is set.
- **Edit accounts** drawer: pick a Goal of the current tab, then tick its BankAccounts (pay-down keeps one). Hidden accounts and Fund hosts are not offered. Moving an account shows "Moved {account} off {goal}".
- Fund drawer: balance, progress, **Add entry** (Deposit / Withdrawal / Interest, amount, date, note), date-grouped entries with the balance after each date, delete per entry, **Edit goal**.
- **Manage** (reorder) is not built yet; the Debt plan payoff month shows a placeholder until Phase 10.
- Toasts: Goal created / saved / deleted, Accounts saved, Entry added / deleted, Assigned to {Fund}.

---

## S9 — Investments

**Route:** `/investments`

### Layout

```
┌──────────────────────────────────────────────────────────────┐
│  Investments     Total $X          change $X (x%)  [1 month] │
│  [allocation donut or stacked bar by account]                │
│  Account name     sparkline                    $value   Δ    │
└──────────────────────────────────────────────────────────────┘
```

### Behavior

- Read-only. No trade ticket. Visible BankAccounts in the Investments display group only.
- Timeframe toggle 1 month (default) / 3 months / 1 year in `?range=1m|3m|1y`.
- **Portfolio total** card: total in Base currency, change over the timeframe with % (green up, red down).
- **Allocation** card: donut by account with legend (name, % of total, value).
- Account list: name, institution (or Manual) and mask, sparkline over the timeframe, % of total, value (native), change (native, signed). Rows are not clickable; edit accounts on Accounts.
- Account-level value only; Plaid holdings/positions are not stored in V1.
- Empty state if no investment accounts: "No investment accounts yet." with **Go to Accounts**.

---

## S10 — Forecasting

**Route:** `/forecast` — sub-tabs in the URL: `?tab=year` (default) | `month` | `debt`.

### Year — Layout

```
┌──────────────────────────────────────────────────────────────┐
│  Forecasting   Year | Month | Debt            ◀ 2026 ▶       │
│  [Cash flow] [Cash] [Cards] [Savings] [Fixed] [Variable]     │
│  [Debt payments] [Total debt]                                │
│  [projected balance area chart — 12 months, buffer line]     │
│  ⚠ 2 shortfalls: Mar 6 (−$42), Apr 6 (−$18)                  │
│                                                              │
│  Revenue                                                     │
│  Salary     $3,400/mo typical    [12-month sparkline]     >  │
│  Reimbursement  Mar 14  $250  Expected                    >  │
│  Savings / Fixed expenses / Variable expenses  (same)        │
│  Debt (computed)                                             │
│  Amex payment  $2,097 Jan … [sparkline]   Payback $1,453  >  │
└──────────────────────────────────────────────────────────────┘
```

### Year — Behavior

- Year navigator. Summary **cards** (not a summary spreadsheet row).
- Projected balance chart (Operating cash, month-end). Current month highlighted; past actuals solid, projections dashed. Safety buffer as a thin horizontal line. Shortfall callout lists days below the buffer; clicking one opens that Month.
- Collapsible card groups. Each item: name, typical monthly amount, sparkline or month chips — **not** an editable 12-column matrix. Items paid from a card show the card's logo; savings items pointing at a Fund show the Fund name.
- One-offs sit under their group (Income, Savings, Fixed, or Flexible) with date, amount, and an Expected / Done / Cancelled badge.
- Click item → drawer: per-month Plan amounts + "copy to all months", day of month, pay-from account, Fund (savings). Add/delete item from section header / row action; **+ One-off** in each section header. Lines are grouped like Budget: Income, Savings, Fixed, Flexible, Non-monthly (CAP-101); the Year tab and Budget edit the same amounts, so there are no seed buttons.
- Debt section is read-only: card payments, loan payments, Payback per month. Row click → Debt tab focused on that liability.
- Past months: chart draws Plan (dashed) and Actual (solid) when Actuals exist.
- Confirm dialog for delete.

### Month — Layout

```
┌──────────────────────────────────────────────────────────────┐
│  Forecasting   Year | Month | Debt          ◀ January 2027 ▶ │
│  Opening $4,524   Low point $150 on Jan 6   Closing $9,115   │
│  [daily area chart · buffer line $150 · today marker]        │
│                                                              │
│  Jan 1 · −$1,500 · balance $3,024                            │
│    Rent                                   −$1,500            │
│  Jan 3 · −$2,835 · balance $189                              │
│    Amex payment (statement)               −$2,097            │
│    Car loan payment                         −$538            │
│    Electricity                              −$200            │
│  Jan 30 · +$3,211 · balance $9,115                           │
│    SEO Gets                               +$3,633            │
│    Payback  −$1,453  (Delta $1,200 · Blue $253)              │
└──────────────────────────────────────────────────────────────┘
```

### Month — Behavior

- KPI strip: Opening · Money in · Money out · Closing · Lowest. In and Out show "actual · planned" when the month spans today.
- "Month at a glance" chart: in bars above zero, out bars below, planned bars lighter after today; Operating cash line solid through today and dashed after; Safety buffer line, Today marker, shortfall dots; Daily / Weekly toggle (`view=weekly`). Clicking a day scrolls the ledger to it.
- Shortfall callout: first day below the buffer, how far below, how many days; "Show" scrolls to it.
- "Every in and out" ledger: Opening balance row, date groups (header: date and net), each line with its kind tag and **the balance after it**, a Today divider, Closing balance row. Transaction lines open the transaction drawer; plan lines open their row or One-off drawer; card, loan, and Payback lines open the Debt tab. "Jump to today" in the current month.
- After today this month, plan lines follow their status (CAP-101): Paid lines are gone, a Late line sits on tomorrow with a red **Late** badge, and a no-day line's remainder shows once per remaining week as "{name} · week of Dec 8".
- Notices for cards that owe Money with no due date. Empty states: no Operating cash accounts (link to Accounts), nothing in or out (Add a transaction).

### Debt — Layout

```
┌──────────────────────────────────────────────────────────────┐
│  Forecasting   Year | Month | Debt                           │
│  Total debt $8,564   Debt-free Jun 2027   Interest 12m $312  │
│  Strategy [Avalanche ▾]  Buffer [$150]  Payback day [Last ▾] │
│  [stacked bars: balance per liability by month · payback ▲]  │
│                                                              │
│  ≡ Amex Delta   $6,046 · 71%   ████████░░ 40% of $15,000     │
│    Statement $6,200 · min $600 · due Feb 5 (in 12 days)      │
│    APR 29% · Pay: statement · this month $2,568 + $1,200     │
│    Interest next period $0 · paid off Apr 2027            >  │
│  ≡ Truck loan   $31,980 · 7% APR · $538/mo · Mar 2033     >  │
│  ≡ André (BRL)  R$51,680 ≈ $9,381 · balance only · May 2027  │
└──────────────────────────────────────────────────────────────┘
```

### Debt — Behavior

- Strategy, Safety buffer, payback day edit inline and recompute (same values as Settings → Plan).
- Liability cards in Debt plan order; drag handle (≡) reorders and switches to Custom. Out-of-plan liabilities sit in a collapsed "Not in plan" group.
- Card click → Accounts, where the card's drawer has the credit section. Move up / Move down buttons reorder by keyboard alongside the drag handle. Loan click → **Loan payoff drawer**: summary (payment, total interest, payoff date), extra-payment compare cards (+$0 … +$300, custom), balance chart, year-grouped amortization list. **Use this** on a scenario saves `extra_payment`.
- Text summary under the chart for screen readers (debt-free month, total interest).

---

## S11 — Settings

**Route:** `/settings`

Opened from the top-chrome gear.

### Layout

Vertical stacked sections (cards), no sub-nav:

- **Profile** — name, email (read-only), avatar, change password
- **Household** — people with inline names, **Add person**, delete (confirm; their Transactions become Shared). The Owner can **Invite** a person by email: the link shows once with **Copy link**, then the row reads "Invite pending, expires Jan 1" with **New link** and **Cancel invite**. Rows of people with a login show their email, an **Owner** or **Member** tag, and for the Owner **Remove access** (confirm). A Member sees the list read-only and **Leave household** (confirm).
- **Accounts shortcut** — link to `/accounts` (connect/disconnect lives there)
- **Categories** — opens category manager drawer
- **Dashboard** — widget visibility / order (same as Customize). Defaults omit Advice and Weekly Recap.
- **Budget** — copy-forward toggle (no rollover)
- **Plan** — Safety buffer, payback day, debt strategy
- **Currency** — Base currency
- **Data** — export transactions CSV

### Behavior

- Disconnect uses a **confirm dialog**, then sets the Plaid item `disconnected` and **keeps** BankAccounts and Transactions.
- Change password is a small form on the page or a confirm-style dialog.

---

## S11b — Household invite

**Route:** `/invite` (the link carries its token after `#`). Works signed in or out, in the same card as Log in.

- Signed out: "Gabriel invited you", with **Log in** and **Sign up**, Google on both. Either one returns here.
- Signed in with the invited email: **Join household**, then the Dashboard with toast "You joined Gabriel's household". If the login has its own accounts: "Your own accounts will be set aside while you're in this household. They come back if you leave."
- Signed in with another email: names the invited email and offers **Log out**.
- Expired, used, cancelled, or replaced: "This invite no longer works. Ask for a new one."

---

## S12 — Credit Cards

**Route:** `/credit-cards` (sidebar, after Accounts)

### Layout

```
┌──────────────────────────────────────────────────────────────┐
│  Credit Cards                                                │
│                                                              │
│  ┌ Travel Rewards ─────┐  ┌ Benefits ─────────────────────┐  │
│  │ $1,842.50           │  │ Card product [ preset      ▾] │  │
│  │ Available   Limit   │  │ This month    Year to date    │  │
│  │ Usage ▓▓░░░░░░ 23%  │  │ Earn rule  Rate  Spend  Earned│  │
│  │ APR        24.99%   │  │ Benefit credits ▓▓▓▓░ $10/$15 │  │
│  │ Period  Oct 18–Dec 3│  │ Perks · Annual fee            │  │
│  │ Rewards 936 pts≈$11 │  └───────────────────────────────┘  │
│  └─────────────────────┘  ┌ Billing period ───────────────┐  │
│  ┌ Everyday Cash ──────┐  │ ‹  Oct 18 – Nov 17 · open   › │  │
│  │ ...                 │  │ Cafe   [Better with X] -$23.00│  │
│  └─────────────────────┘  └───────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

### Behavior

- Left column: one tile per visible credit BankAccount, in name order: current balance, available credit, limit, usage, APR, open billing period, and Rewards earned this month. Pressing a tile selects it (`?card=<id>`); the first card is the default.
- Benefits: the Card product picker lists the presets and saves on change (toast). With Card benefits: Rewards earned this month and year to date, the Earn rule breakdown, Benefit credits used in the current period, perks, and the annual fee. Without: a prompt to pick a Card product.
- Billing period: the selected card's Transactions for the open period, with previous / next Statement navigation and the period total.
- **Better card:** a purchase that another of the User's cards would have earned more on shows `Better with <card>` here and in the Transactions feed (credit card purchases only).
- No credit cards: empty state linking to Accounts.

---

## Drawer Catalog

| Drawer | Trigger | Contents |
|--------|---------|----------|
| Transaction | Row click / + Add | Merchant, date, native amount, category, account, notes, similar, transfer toggle, **Assign to Fund** (any Transaction on a Fund host; shows "In {Fund}" once assigned); or add form |
| Account | Account row / + Add (manual) | History sparkline, recent tx, in cash plan / in debt plan toggles; credit: Card terms, Statement, Statement periods; loan: Loan terms; savings: APY, Funds + Unassigned; or manual account fields including currency |
| Loan payoff | Debt tab loan / account drawer **View payoff** | Payment, total interest, payoff date, extra-payment scenarios, balance chart, amortization by year |
| Budget category | Budget row | Planned amount for category+month |
| Recurring | Row / + Add | Amount, cadence, next date, mark paid, skip |
| Goal | Card / + Add / Edit accounts | Name, thumbnail, target, date, type, funding (Accounts / Fund + host); or associated BankAccounts |
| Fund | Fund card | Balance, target, date-grouped entries, + Entry |
| Forecast item | Row / + Add | Name, day of month, 12 Plan amounts, copy-to-all, pay-from account, Fund (savings) |
| One-off | One-off row / + One-off | Name, date, amount, account, Category, Fund, status, matched Transaction |
| Category manager | Filters gear / Settings | List with icon; create/edit in a popover next to the button or row; delete confirm. Groups are listed apart, with an Archived badge |
| Add to group | New group with dates / ⋯ → Add transactions | Ungrouped Transactions from the group's days, to select and add |
| Report transactions | Report category or month click | Filtered `transaction-feed`; a row opens the Transaction drawer, closing it returns here |

## Dialog Catalog (small, confirm only)

| Dialog | Trigger |
|--------|---------|
| Confirm delete | Delete category, forecast row, One-off, goal, Fund entry, manual Statement, manual account |
| Confirm disconnect | Disconnect Plaid item |
| Confirm copy budgets | Copy previous month |

---

## Color Palette

| Usage | Token | Light | Dark |
|-------|-------|-------|------|
| Background | `--background` | `#FFFFFF` | `#0A0A0A` |
| Card | `--card` | `#FFFFFF` | `#141414` |
| Border | `--border` | `#E5E7EB` | `#27272A` |
| Positive / on track | `--positive` | `#16A34A` | `#22C55E` |
| Negative / over | `--negative` | `#DC2626` | `#EF4444` |
| Primary / CTA / progress | `--primary` | `#EA580C` | `#FB923C` |
| Muted text | `--muted` | `#6B7280` | `#9CA3AF` |
| Warning badge (At risk) | `--warning` | `#EAB308` | `#FACC15` |

---

## Typography

- **Headings / KPI values:** Inter or system font, semibold
- **Body / lists:** Inter, regular, 14px
- **Amounts:** Tabular nums (`font-variant-numeric: tabular-nums`)
- Generous row padding; thin horizontal separators — list feel, not grid feel

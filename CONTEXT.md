# Money Airport

Personal finance for one User: where money went this month, and whether the month is on track. The product is a widget dashboard, not a spreadsheet and not a household ledger.

## Language

### Product

**Money Airport**:
The product. The shipping name everywhere.
_Avoid_: CashPilot, Cash Pilot

**User**:
The authenticated person who owns the books. V1 is one User, one login.
_Avoid_: customer (except Stripe Customer), household, member, account holder

### Money

**Money**:
An integer amount of cents in a single ISO currency. Display conversion happens at the edge.
_Avoid_: dollars, float, decimal money

**Native amount**:
Money in the BankAccount’s own currency. Stored on the Transaction or balance; never overwritten by conversion.
_Avoid_: converted amount as the source of truth

**Base currency**:
The User’s chosen currency for totals, Budget, Reports, Forecast, net worth, and Goal progress. Default USD. Editable in Settings.
_Avoid_: display currency as a separate idea from base

**Exchange rate**:
A daily rate from one ISO currency into the Base currency. Reais use Banco Central do Brasil's PTAX closing rate; other currencies use the European Central Bank. Profit-and-loss uses the rate on the Transaction date (last business day if none, at most 14 days back). Balances, net worth, and Goal progress use the latest rate.
_Avoid_: a single spot rate for history; crypto / unofficial codes in V1 totals

### Institutions

**PlaidItem**:
One connection to one institution for a User. Disconnect sets status to disconnected and keeps history. It is not a BankAccount.
_Avoid_: bank, connection (when you mean the PlaidItem or the BankAccount — pick one)

**Pluggy connection**:
One Brazilian bank the User authorized in Pluggy Passport, named by its Item ID. It is to Pluggy what a PlaidItem is to Plaid: disconnecting keeps history. The User types its bank name, because Pluggy does not say it. All of a User's connections share one pair of **Pluggy credentials** (Client ID and Client Secret), which belong to that User alone.
_Avoid_: Pluggy item, Meu Pluggy account, bank

**BankAccount**:
An account linked through Plaid or Pluggy, or kept by hand (cash, credit, investment, loan, vehicle, property). Hidden BankAccounts are omitted from net worth, Budget account-scope, and Goals.
_Avoid_: account (alone), Shared account, goal account as a global flag

**Operating cash**:
The BankAccounts the plan pays bills from and receives income into. Defaults to visible `checking` BankAccounts; each cash BankAccount has an "in cash plan" toggle. The Forecast's projected balance and the Safety buffer apply to Operating cash only, not to savings that host Funds. Operating cash in more than one currency splits into one **ledger** per currency: the Forecast Month shows each currency in its own Money (no conversion), with the plan items paid from that currency's accounts. Plan items paid from Operating cash (no account) belong to the first ledger (Base first).
_Avoid_: checking balance as a fixed single account, Cash group (when you mean the plan's cash)

**Card terms**:
The repayment facts of a credit BankAccount: credit limit, APR, statement close day, payment due day, and Payment rule. Plaid Liabilities fills them when the institution supports it, and Pluggy's bills fill the close and due days (never the APR); the User can enter or override them. A User override wins over the bank on later syncs.
_Avoid_: card settings, card config

**Installment plan**:
A card purchase the bank bills over N monthly Statements ("Deck 5/24"): a count, the Statement month of the first installment, and the amount per installment (purchase ÷ N unless the User enters one; the last absorbs rounding). Each future projected Statement bills that month's installment, so the card payment includes it. Budget, Spending, and Reports still count the full purchase on its date, and the card balance stays the full amount owed. A real Statement's balance wins for its own month.

**Parcela**:
One part of a purchase that a Brazilian bank bills as its own Transaction, numbered "3/10". It counts for its own amount in the month the bank posts it, and one dated in the future is not a Transaction yet. It differs from an Installment plan, which counts the full purchase on its date, so a parcela can't have a plan. The Forecast expects the parcelas still to come, one on each future Statement, from the newest one the bank posted, and leaves them out of the next Statement's balance. A purchase with no parcela in the newest billing period was paid off early, so nothing more is expected.
_Avoid_: installment (for a parcela), plan

**Remittance cost**:
What sending Money from Base to another currency costs: a fixed fee in Base plus a percent of each transfer, set by the User. The Forecast Month of another currency that goes below its Safety buffer estimates the Base Money to send at the latest rate plus this cost, and can plan it as two One-offs: Base out on the send date, the other currency in on arrival.

**Pay ahead**:
How many days (0–10) before a card's due date the User pays it. User-set, default 0; Plaid never fills it.

**Pay date**:
The day a card's scheduled payment leaves Operating cash in the plan: the due date with Pay ahead 0; otherwise Pay ahead days before it, moved back to Friday when that lands on a weekend, and never on or before the Statement's close.

**Statement**:
One closed billing period of a credit BankAccount: period start/end, statement balance, minimum payment, due date. From Plaid Liabilities, from Pluggy's closed bills, entered by the User, or read by a Statement import. One the User entered wins over the bank's for the same close. Charges after the last close are the **current period spend** (unbilled).
_Avoid_: invoice, bill (for a card), month (when you mean the statement period)

**Statement import**:
Reading a closed Statement's OFX, QFX, or QBO file into a manual credit BankAccount (cards Plaid can't keep synced). It saves the Statement and reconciles the file's lines with the Transactions the User entered by hand: a hand-entered Transaction with the same amount within 3 days of a line is confirmed and takes the bank's amount and date, keeping the User's name, Category, notes, and splits; a line with no match is added. Each line's bank id is kept, so importing the same file again adds nothing.
_Avoid_: CSV import, sync (for a manual card), upload

**Not on statement**:
A hand-entered Transaction inside an imported Statement's period (up to 3 days before the close) that no line matched. It stays in the ledger with a badge until the User keeps or deletes it.
_Avoid_: missing, unmatched (in User-facing copy), orphan

**Card product**:
The issuer's product a credit BankAccount is, e.g. a named cash-back or travel card. The User picks it from presets kept in the repo; each preset is derived from the issuer's benefits page.
_Avoid_: card type (that is the BankAccount type), card tier

**Card benefits**:
What a Card product gives back: a Reward currency with a unit value, a base rate, Earn rules, Benefit credits, perks, and the annual fee. Stored per credit BankAccount when the User picks a Card product.
_Avoid_: rewards program (alone), perks (when you mean all of it)

**Reward currency**:
What a card pays rewards in: `cash_back`, `points`, or `miles`. Points and miles carry a **unit value** (cents per unit) so they can be shown as an estimate in Money.
_Avoid_: reward type, point type

**Reward category**:
The merchant type an Earn rule or Benefit credit pays on (dining, groceries, gas, travel, transit, streaming, entertainment, drugstores, online shopping, other). Mapped from the Plaid category at read. It is not the User's Category.
_Avoid_: Category (that is the User's bucket), MCC

**Earn rule**:
A rate a card pays on a Reward category or merchant, with an optional spend cap per calendar period. Spend past the cap, and spend no rule matches, earns the base rate.
_Avoid_: multiplier (alone), bonus category as a stored total

**Benefit credit**:
A statement credit a card gives per calendar period (month, quarter, half year, year) on matching purchases, e.g. a monthly dining credit. Used and remaining are computed at read.
_Avoid_: cashback (that is a Reward currency), coupon

**Rewards earned**:
The units and estimated Money a card earned on its Transactions in a period, computed at read from Card benefits. Never stored. Transfers earn nothing; refunds subtract.
_Avoid_: points balance (the issuer's number, which the app does not know)

**Better card**:
The User's other visible credit BankAccount, in the same currency, that would have earned more estimated value on a card Transaction. Compared by Earn rule rate, caps ignored. Only purchases on a credit BankAccount are compared.
_Avoid_: recommended card, best card as a stored field

**Payment rule**:
How the plan pays a card each period: `statement_balance` (pay in full), `new_charges` (pay the current period spend, at least the minimum), `minimum`, or `fixed` (a set amount, at least the minimum). Payback lump sums come on top.
_Avoid_: autopay (the bank feature, which the app does not control)

**Loan terms**:
The repayment facts of a loan BankAccount: principal, APR, term in months, first payment date, payment day, scheduled payment (computed with the standard amortization formula unless entered), and extra monthly payment. All optional except the balance; a loan with no APR or term is a balance-only liability (e.g. a personal loan from a person, in any ISO currency).
_Avoid_: financing, installment plan as a separate entity

**Amortization schedule**:
The month-by-month split of a loan's payments into interest and principal until payoff, computed at read time from Loan terms. Never stored.
_Avoid_: loan table, schedule rows as stored data

**APY**:
The yearly interest rate on a savings or investment BankAccount, entered by the User (Plaid does not provide it). The Forecast compounds it monthly.
_Avoid_: interest (alone), yield as a stored balance

**Stripe Customer**:
The Stripe object that represents this User as someone who may be billed. One per User. Not a Connect Account.
_Avoid_: Stripe Account, Connect Account, account (for billing)

**Subscription**:
The Stripe object for this User’s plan. One per User. V1 is a Free Product at Price $0, created after signup, with no payment method.
_Avoid_: trial, plan (the deprecated Stripe object), paid Product in V1

### Activity

**Category**:
A User-defined bucket for Transactions, with kind (income | expense | transfer) and, for expenses, a budget group (fixed | flexible | non_monthly). Putting a Transaction in a transfer Category makes it a Transfer.
_Avoid_: Plaid category as the User-facing name (that is ingest metadata)

**Group**:
A special expense Category that gathers Transactions from other Categories: a theme (Travel), one trip, or the people it was for. A Transaction in a group keeps its own Category but counts only under the group in Budget, Spending, Reports, and Category Actuals. A Transaction is in at most one group, added by hand, one or many at a time. A group may have dates, which offer the Transactions from those days for review; nothing joins on its own. It sits in a budget group and is planned like any Category. An archived group leaves the pickers and the months where it has no plan and no spending. Split parts and Refunds follow their original into its group. A group is never a Transaction's Category, and never turns back into a plain Category.
_Avoid_: budget group (fixed | flexible | non_monthly), parent category, tag

**Uncategorized**:
A real seeded Category per User. It cannot be deleted. Deleting any other Category reassigns its Transactions here. After ingest, every Transaction has a Category.
_Avoid_: null category, empty category

**Rule**:
A User's instruction that files every Transaction with a merchant, and optionally an exact amount, in one Category. Applied to existing Transactions when saved and to synced ones after.
_Avoid_: auto-categorization (alone), filter

**Refund**:
A positive Transaction linked to the expense it pays back. It takes the expense's Category, so the two net out.
_Avoid_: reversal, chargeback (the bank's process)

**Transaction**:
A dated movement of Money on a BankAccount (or a manual entry). Pending Transactions count in Budget, Spending, Reports, and the Forecast Month. Amount sign: positive = income, negative = expense.
_Avoid_: row, cell, ledger line, transfer (unless it is a Transfer)

**Split**:
A Transaction divided into parts, each with its own Category and amount, that add up to the original amount to the cent. The original keeps the first part; each other part shows as its own Transaction in the feed, marked Split.
_Avoid_: sub-transaction, child transaction (in User-facing copy)

**Transfer**:
A pair of Transactions that moved Money between two of the User’s BankAccounts in the same currency (including a card or loan payment when both sides exist). A payment that a card connected through Pluggy received is a Transfer on its own, even when the account that paid it isn't connected. So is money the bank marks as put into or taken out of an investment. Tagged `transfer` or `savings_transfer`. Excluded from Budget actuals, Spending, and Reports income/expense. The Forecast Month counts one that moves Operating cash (to savings, a card, a loan) and leaves out one whose two sides both sit on Operating cash. Still visible in the feed. Not a Zelle/Venmo to someone else. A transfer between currencies (dollars out, Reais in) is never paired automatically; the User links the two sides by hand, and the pair shows the effective rate (received ÷ sent).
_Avoid_: all Plaid TRANSFER_* as Transfers; cross-currency auto-pairs in V1

### Planning

**Budget**:
The month's plan, read by Category: a Category's planned Money is the sum of its Plan lines that month, in Base currency. Groups: Income, Savings, Fixed, Flexible, Non-monthly (from the Category). Setting a Category's planned amount keeps its other lines and puts the rest on the Category's own line (the one named after it, with no day). Left to budget = income planned − expense planned. Copy-forward copies non-Recurring lines to the next month. There is no remaining/overage rollover in V1.
_Avoid_: rollover, envelope carry, zero-based as a religion name

**Recurring**:
A label on a Plan line, not a separate thing: the line has a merchant, cadence (weekly, monthly, yearly), next date, and an active flag, and fills its months from the cadence (a month the User edited keeps the edit). Detection suggests charges that look recurring; adding one makes a Recurring line. Mark paid records the month paid without inserting a Transaction. Replaces the old RecurringItem.
_Avoid_: RecurringItem, bill as a separate entity, paid Transaction created by the app

**Paid**:
A dated Plan line's month once a matching Transaction posts (Recurring: its merchant, and BankAccount when set; others: its Category, amount within 10%, date within 7 days) or the User marks it paid. One Transaction pays at most one line. A Paid line projects nothing.
_Avoid_: settled, cleared

**Late**:
A dated Plan line whose day has passed this month without being Paid. The Forecast Month projects it tomorrow, tagged Late.
_Avoid_: overdue (for plan lines), missed

**Goal**:
A save-up or pay-down target. Funding is either **accounts** (progress is the real balances of associated BankAccounts, converted to Base at the latest rate) or **fund** (see Fund). Pay-down Goals are always accounts-funded.
_Avoid_: allocation, Allocate funds

**Goal association**:
The link from an accounts-funded Goal to BankAccounts. A BankAccount belongs to at most one Goal; associating it moves it off the previous Goal. Save-up: many assets. Pay-down: zero or one liability. A Goal with no BankAccounts has progress of 0. A BankAccount that hosts Funds cannot also be associated.
_Avoid_: linked account (singular), goal account pool, is_goal_account

**Fund**:
A save-up Goal that lives inside one asset BankAccount (its **host**) alongside other Funds, e.g. Emergency, Vacation, and Green Card in one savings account. Its balance is the sum of its Fund entries. **Unassigned** = host balance − sum of its Funds; the app warns when that goes negative. Interest earned on the host is split across its Funds pro rata by month-start balance.
_Avoid_: envelope, virtual account, sub-account

**Fund entry**:
A dated deposit, withdrawal, or interest amount on a Fund, in the host's currency. It may point at the Transaction that moved the Money (usually a `savings_transfer`). Entered by the User, created from a Transaction, or created by the interest split.
_Avoid_: allocation, contribution ledger

**Plan line**:
A named line in the plan, stored as a `forecast_row`: one model behind Budget, Recurring, and the Forecast Year tab. It has a Category (its Budget group follows from it), an optional day of month, an amount per month, and may be Recurring. A line with no day is spending: it shares its Category's actual for the month, and what is left of its plan spreads over the month's remaining weeks. A line may link a Recurring line to read that merchant's Actuals. It has a **pay-from** BankAccount (default: Operating cash). A row paid from a credit card adds to that card's projected balance instead of Operating cash; the card's payment then leaves Operating cash on its due date. A savings row may point at a Fund, so its deposits grow that Fund. A row may be paid in **installments** (a count and the month of the first): it plans only those months, each named "n/N" ("Car installment · 32/33"), and ends after the last.
_Avoid_: ForecastRow (old name), spreadsheet row, forecast cell as the plan’s identity

**One-off**:
A single dated plan item (expected reimbursement, planned withdrawal, a one-time bill). Status `expected`, `done`, or `cancelled`. It becomes `done` when a matching Transaction arrives (same sign, amount within 5%, date within 7 days) or when the User marks it.
_Avoid_: receivable, extra (as a section name)

**Safety buffer**:
The lowest Operating cash balance the plan will allow on any day. Base cents, default $150, set by the User. Payback never pushes the projected balance below it. Operating cash in another currency (a Reais checking) has its own Safety buffer in that currency, default 0.
_Avoid_: minimum balance (the bank's rule), cushion

**Debt plan**:
The ordered list of liabilities (cards and loans) that Payback pays down. Order comes from a strategy: `avalanche` (highest APR first, default), `snowball` (lowest balance first), or `custom` (User drag order). Each liability has an "in debt plan" toggle.
_Avoid_: payoff goal (that is a pay-down Goal), debt bucket

**Payback**:
The extra Money the plan sends to debt each month: the lowest projected Operating cash balance from the payback day until the next income lands, minus the Safety buffer, never below 0. It is paid on top of scheduled card and loan payments, in Debt plan order. What one liability does not need **spills over** to the next, e.g. from the last card to a personal loan. Anything left over stays in Operating cash.
_Avoid_: lump sum (alone), extra payment (that is a Loan terms field), sweep

**Projected interest**:
Interest the plan expects a liability to add next period: for a card, the unpaid statement balance (after scheduled payment and Payback) × APR / 12; for a loan, the Amortization schedule's interest. Shown, never stored.
_Avoid_: finance charge as stored data

**Plan amount**:
The Money on a Plan line for a given month: the User's stored amount, or for a Recurring line with none stored, what its cadence gives. Always the plan, even for past months.
_Avoid_: is_actual on the stored amount

**Actual**:
Money summed from matching Transactions at read time. A Recurring line, or a line linked to one, matches that merchant (and BankAccount when set). Otherwise match the Category. A line with neither has no Actuals.
_Avoid_: overwriting the Plan amount with Actuals

### Retail Sync

**Retail Sync**:
Reads the User's store orders through a Chrome extension and splits each matching Transaction by what was bought. It never holds a store password.
_Avoid_: receipt scan, scraper

**Store account**:
One login at one store (Amazon, Walmart, Sam's Club, Home Depot, or Lowe's), named by the User. A store can have several. Disconnecting one deletes its Orders and leaves split Transactions split.
_Avoid_: BankAccount, account (alone)

**Order**:
One purchase in a Store account: its number, date, total, and Order items. A total is before gift cards and points, so it is not always what the bank sees.
_Avoid_: Transaction, receipt

**Order item**:
One line of an Order: title, quantity, and price. Its Category comes from the User's earlier choice for that product, then the store's department, then AI. AI picks among the User's expense Categories or answers "unsure"; it does nothing else in V1.
_Avoid_: product (that is what an earlier choice is remembered for)

**Charge**:
Money a store took or gave back once, with its date and card digits. A Charge, not an Order, is what matches a Transaction: one Order can have several, and one can pay for several Orders. Applying it sets the Transaction's Category or splits it, one part per Category. Undo puts the Transaction back.
_Avoid_: payment, Order total

### Out of V1

These are not domain objects in V1. Do not put them on screens or in the schema as live features.

**Advice**, **AI Assistant**, **Weekly Recap**, **Shared** (household), **rollover**, **remittance and tax calculators** (Remessa Online / Wise fees, IOF, pro-labore, INSS, IRRF), **spreadsheet or CSV import** of history or opening balances (a Statement import of an OFX/QFX/QBO file into a manual card is in), **payroll audit** (checking paychecks against hours, rate, and withholding).

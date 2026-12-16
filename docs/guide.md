# Using Spending Ledger

## Choose a mode

Select **Open personal ledger** to start with an empty ledger. Your data is stored
under a different browser key from the sample demo. Balances and budgets do not
sync across browsers or devices.

Select **Download backup** to save transactions and budgets in a JSON file.
Keep that file somewhere you trust. **Restore backup** validates the file and asks
for confirmation before replacing your personal ledger and budgets.

## Add or import transactions

Select **Add transaction**, enter the date, description, category, and amount,
and choose **Expense** or **Refund**. Use **Edit** on a transaction row to
change or delete it.

For a batch, choose **Import CSV**. The preview shows which rows are ready to
import and why a row needs attention. Review it, then choose **Import selected**.
The import dialog also provides a sample download dated today.

```csv
date,description,amount,category
2026-12-15,Groceries,450.00,Food
2026-12-15,"Jeepney, two rides",26.00,Transport
2026-12-16,Store refund,-59.00,Shopping
```

- Include `date`, `description`, and `amount`. The `category` column is optional.
- Use `YYYY-MM-DD` dates and peso amounts with at most two decimal places.
  Use a negative amount for a refund.
- Valid categories are Food, Transport, Bills, Shopping, and Other. Blank or
  unknown categories go to Other.
- The limit is 1 MB and 1,000 data rows. Invalid rows cannot be selected.
  Rows with a matching date, amount, and description are unchecked by default.
  Select them if the transactions are genuine repeats.

## Find and export transactions

Search by description or filter by category and date in **Transactions**.
The date range includes both endpoints. **Clear filters** returns to the
full history. The list shows 25 entries per page.

**Export CSV** downloads all matching entries across pages. Refunds keep
their negative amounts. Descriptions that spreadsheet apps may interpret as
formulas get a leading apostrophe. Use the JSON backup to preserve original
descriptions, transaction IDs, and budgets when moving to another browser.

## Read the dashboard

Select **Weekly** or **Monthly**. Weeks start on Monday, and months start on
the first. The previous period is compared through the same elapsed day or,
for a shorter month, through its final day.

**Spending by category** shows each category’s share of expenses for the
selected week or month. Refunds are excluded from the donut so it shows
where money went. Refunds still reduce the dashboard’s net spending.

**Net spending** is expenses minus refunds. **Budget remaining** is the
selected period's budget minus net spending. Use **Edit budgets** to set
weekly or monthly limits, and select a category to show only its transactions
for the selected period.

## How the app stores and reports data

The app converts peso amounts to integer centavos before saving them. This
keeps totals exact when amounts have two decimal places.

The React app loads browser storage or the local API:

- **GitHub Pages.** Personal mode starts with an empty ledger. In the sample demo, [sample-data.ts](../web/sample-data.ts) provides fictional
  transactions on first use. [data.ts](../web/data.ts) reads and writes browser
  storage, and React calculates the category totals from those transactions.
- **Local database.** [server.py](../backend/server.py) validates writes and
  stores them in PostgreSQL. [summary.sql](../backend/summary.sql) calculates
  category totals for both reporting periods. The API returns those totals
  with the transaction list.

In either mode, [csv.ts](../web/csv.ts) validates the file in the browser.
Only the selected transactions are saved. In database mode, a batch is saved
in one transaction and repeated transaction IDs are ignored.

## Accounts, income and cash flow

Choose Bank, GCash or Cash when recording an entry. Earlier entries appear
under Unassigned until edited. Select an account to narrow the charts,
cash flow, bill list and transactions. The overall budget covers all accounts.
Income adds to cash flow. Refunds reduce expenses. Cash flow measures the
selected period and excludes any opening balance.

Choose a report month to review its dashboard and filter history to that month.
Clear filters to see all dates. Weekly returns to the current week.
Edit budgets lets you set an overall limit just for the selected month.
Leave it blank to use the sum of category budgets. Category limits repeat.

## Monthly bills

Add a bill in Monthly view. The due day moves to the last day in shorter
months when necessary. Mark paid records one expense for that month, dated
on the due date or today if earlier. Edit the transaction to adjust its date.
Undo payment removes that expense. Stop recurring hides the schedule from
the selected month onward and preserves recorded transactions.

## File compatibility

CSV accepts optional account and type columns. Use Bank, GCash, Cash or
Unassigned and expense, refund or income. Income and expenses are positive.
Missing accounts default to Unassigned. Exports include both columns.
JSON backup version 2 includes schedules, monthly limits and payment links.
Version 1 backups still restore. Use JSON to preserve schedules and budgets.

## Personal planning

- Choose **Category budgets → Add category**. For example, name it Load and enter your weekly and monthly limits separately. Existing entries stay in their original categories. Edit them to reclassify. Create categories before importing CSV rows with their names.
- Budget alerts use all wallets and current weekly, monthly and payday totals, even while looking at history. Expenses minus refunds count. Income and transfers are excluded. A zero limit alerts on positive spending. New categories increase the default overall limit unless you set a monthly override.
- At exactly 100% you see Limit reached. Going over triggers another alert. Further spending updates the amount without repeated popups until you return below a threshold. Choose **Enable browser alerts** on a supported desktop browser and allow notifications. The test alert confirms setup. Amounts and category names may appear on the lock screen. Keep the app open. No background delivery or paid service is used.
- Choose **Set paydays**. A plan for the 15th and 31st resets on the 15th and final day of each month. Each cycle starts fresh, even after overspending. Dates that coincide in a short month count once.
- **Savings goals** track total saved manually. Update the saved total as you make progress. **Wallet activity** shows changes, not bank balances. Record transfers once. Remove an incorrect transfer and record it again.
- Use a JSON backup to keep plans, categories and transfers with transactions. CSV contains transactions only. Store backups privately. Notification preferences are per browser and mode.

Use Overview for totals and alerts, Transactions for history and search, Planning for bills, paydays, goals and wallets, and Reports for charts and category budgets.

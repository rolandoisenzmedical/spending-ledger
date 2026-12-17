# Spending Ledger

Track income, spending and cash flow in Philippine pesos across Bank, GCash and Cash.
Review past months, set monthly limits and mark recurring bills paid. Add expenses and refunds by
hand or import them from a CSV. Compare weekly and monthly spending, set
category budgets, and search or filter transaction history. Export matching
transactions to CSV for spreadsheet analysis.

## Customize the dashboard

On Overview, open **Customize dashboard** to hide or reorder sections.
Use each section heading to collapse it. Under **Category icons and colors**,
choose an icon and a palette color for each category. On phones, use the
bottom navigation and tap **＋** for Quick Add.

**Hide amounts** masks currency on the dashboard, transaction list, planning
and reports, including new budget alerts. Charts still show proportions.
Forms can show values while editing. Exports and backups retain the original
numbers. This is a display preference, not a lock.

Layout, category appearance and privacy are saved in this browser separately
for the sample, personal and database ledgers. They stay outside JSON backups.

## Everyday shortcuts

- **Quick Add** records an expense for today, even when reviewing a past month. Choose an account and category. A blank description uses the category name.
- **Recent** shows up to three categories based on transaction dates. Change the selection before saving.
- **Amount** accepts arithmetic such as `150 + 80 + 45` or `3 × 45`. Multiplication and division come first, rounded to centavos. Check the displayed total before saving.
- In **Transactions**, select **★** to save a favorite in Quick Add. Favorites are templates included in personal backups. Removing a favorite keeps the original entry.
- **Duplicate** and favorites open an editable copy dated today. Save to record it. Copies of bill payments are independent transactions.
- **Undo** restores deleted transactions and removed bill payments, newest deletion first. Dismiss skips that deletion. Reloading or restoring a backup clears undo history.

## Use it on GitHub Pages

- [Open the personal ledger](https://rolandoisenzmedical.github.io/spending-ledger/?mode=personal) to start with an empty ledger.
- [Try the sample demo](https://rolandoisenzmedical.github.io/spending-ledger/) with fictional transactions.

Choose **Light**, **Dark**, or **System** in the header. System follows your device by default. Your browser remembers one theme across both modes.

The two modes use separate browser storage. Your personal entries and budgets
stay in the browser profile you used to enter them. Use **Download backup** to
keep a copy, and **Restore backup** to move your ledger to another browser.
GitHub hosts the app files. The app makes no request to GitHub to save your
transactions. Clearing site data removes the browser's saved records.

## Preview from a checkout

From the repository root in a terminal with Node.js 22.12 or newer:

```powershell
npm ci
npm run preview
```

Open the URL printed by Vite. The demo starts with fictional transactions and
saves changes in your browser. The [portfolio](https://rolandoisenzmedical.github.io/Portfolio/#work) links to the hosted app.
You can try it without an account, database, or paid service.

## Optional PostgreSQL edition for development

Install Python 3.11 or newer and PostgreSQL. Create an empty local database
named `spending_ledger` and a database user that owns it. From the repository root in PowerShell:

```powershell
npm ci
npm run build
python -m venv .venv
.\.venv\Scripts\python -m pip install -r backend/requirements.txt
$env:EXPENSE_DATABASE_URL = 'postgresql://YOUR_USER:YOUR_PASSWORD@127.0.0.1:5432/spending_ledger'
.\.venv\Scripts\python -m uvicorn backend.server:app --host 127.0.0.1 --port 8000
```

Open [localhost on port 8000](http://127.0.0.1:8000/). Replace the placeholders
with your database credentials and URL-encode reserved characters in the
password. The backend creates its tables and default budgets at startup. The
ledger starts empty. This edition is designed for one person on their own
computer and has no sign-in screen.

## Project map

| Path | Purpose |
| --- | --- |
| [web/](web/) | React dashboard, CSV preview, and browser storage |
| [backend/](backend/) | FastAPI, PostgreSQL schema, and spending query |
| [demo/](demo/) | Vite output served by the portfolio or the local API |
| [docs/guide.md](docs/guide.md) | Using the app, CSV format, and how reporting works |
| [AGENTS.md](AGENTS.md) | Instructions for changing this project |
| [handoff.md](handoff.md) | Current state and release checklist |

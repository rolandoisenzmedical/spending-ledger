# Spending Ledger handoff

The project is linked from Featured work on the portfolio homepage. The
static demo is included in `demo/`, and the same frontend can use the local
FastAPI and PostgreSQL backend. The project can run without a paid host.

The Pages app has a sample mode and a personal mode with separate browser
storage. Use a JSON backup to move personal records and budgets between
browsers or recover after clearing site data.

Display preferences live in web/Dashboard.tsx under ledger-display-v1- keys.
Check all four views with amounts hidden and verify Quick Add on mobile
when changing the navigation.

## Start here

- [README.md](README.md) gives the launch commands for both modes.
- [docs/guide.md](docs/guide.md) describes the CSV format, reporting logic, and
  data flow.
- [web/App.tsx](web/App.tsx) holds the dashboard and transaction forms.
- [backend/server.py](backend/server.py) serves the API and the built frontend.

## Check before publishing changes

1. Run `npm run build` from the repository root.
2. Run `npm run preview` and check both reporting periods. Add an expense,
   import a CSV containing a refund and a duplicate, then refresh to confirm
   the entries persist.
3. For API or SQL changes, repeat the flow locally in PostgreSQL mode.
   Verify that refunds reduce spending and that weekly budget edits leave the
   monthly budget intact.
4. Commit the rebuilt `demo/` files on `main`. Publish the contents of `demo/`
   at the root of `gh-pages`, keeping `.nojekyll` and the font license there.
   Check the live app and the portfolio's Featured work link.

The demo keeps each browser's changes in its own local storage. The
database-backed edition is meant to stay on the user's computer. No hosted
backend has been deployed.

Check income, account filters, month changes and payment undo on release. Restore both v1 and v2 backups. The database applies additive account, income, payment and settings migrations on startup.

Budget alerts, custom categories, payday plans, goals and wallet transfers are described in docs/guide.md. Plans and transfers are optional fields in v2 settings. Check old imports, threshold crossings, month end, and filtered totals after reporting changes.

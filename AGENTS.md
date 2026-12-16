# Spending Ledger agent instructions

This file applies to the entire Spending Ledger repository. Start with
[README.md](README.md) for setup and [handoff.md](handoff.md) for the current
state.

- Edit React and TypeScript in `web/`. Edit the API and SQL in `backend/`.
- Keep the same interface working in browser-demo mode and in local PostgreSQL
  mode. Keep demo and personal storage keys separate and preserve support for
  version 1 personal backups.
- Store money as signed integer centavos across TypeScript, Python, and SQL.
  Expenses are positive and refunds are negative.
- Keep reporting consistent in both modes. Weeks start Monday, and comparisons
  use the same elapsed days of the previous period.
- Use fictional transactions in demos, screenshots, and examples. Keep real
  transaction files and database credentials out of the repository.
- Run `npm run build` in this directory after frontend changes. Include the
  regenerated `demo/` files and publish the same output to `gh-pages`. Keep
  the portfolio links and the local API's static mount working.

import type { Transaction } from "./model";

// Prefix formula-like descriptions before quoting for spreadsheet applications.
function descriptionCell(description: string) {
  const safe = /^[\s\uFEFF]*[=+\-@]/u.test(description) || /^[\t\r\n]/u.test(description)
    ? "'" + description
    : description;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function transactionCsv(rows: Transaction[]) {
  return [
    "date,description,amount,category,type,account",
    ...rows.map((row) => [
      row.date,
      descriptionCell(row.description),
      (row.amount / 100).toFixed(2),
      row.category,
      row.income ? "income" : row.amount < 0 ? "refund" : "expense",
      row.account ?? "Unassigned",
    ].join(",")),
  ].join("\r\n") + "\r\n";
}

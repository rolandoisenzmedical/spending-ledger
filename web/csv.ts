import { accounts, categoryNames, parseAmount, validDate } from "./model";
import type { Transaction } from "./model";

export type Preview = { line: number; item?: Transaction; warning?: string; selected: boolean };

function csvRows(source: string) {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows: { line: number; fields: string[] }[] = [];
  let fields: string[] = [];
  let field = "";
  let quoted = false;
  let closed = false;
  let line = 1;
  let rowLine = 1;

  // Treat the end of the file as a newline so the last row uses the same path.
  for (let i = 0; i <= text.length; i++) {
    const char = i === text.length ? "\n" : text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else {
        field += char;
        if (char === "\n") line++;
      }
      continue;
    }
    if (char === "," || char === "\n") {
      fields.push(field.trim());
      field = "";
      closed = false;
      if (char === "\n") {
        if (fields.length > 1 || fields[0]) rows.push({ line: rowLine, fields });
        fields = [];
        rowLine = ++line;
      }
    } else if (char === '"' && !field && !closed) quoted = true;
    else if (char === '"' || closed) throw new Error("Check the quotation marks on line " + line + ".");
    else field += char;
  }
  if (quoted) throw new Error("Close the quoted field on line " + rowLine + ".");
  return rows;
}

function fingerprint(item: Transaction) {
  return JSON.stringify([item.date, item.description.toLowerCase(), item.amount, !!item.income, item.account ?? "Unassigned"]);
}

function rowError(date: string, description: string, amount: number) {
  if (!validDate(date)) return "Use a valid date in YYYY-MM-DD format.";
  if (!description || description.length > 120) return "Enter a description of 1 to 120 characters.";
  if (!Number.isFinite(amount)) return "Enter a nonzero amount with up to two decimal places.";
  return "";
}

export function previewCsv(source: string, existing: Transaction[], available = categoryNames): Preview[] {
  const [header, ...rows] = csvRows(source);
  const names = header?.fields.map((field) => field.toLowerCase()) ?? [];
  if (new Set(names).size !== names.length || !["date", "description", "amount"].every((name) => names.includes(name))) {
    throw new Error("The header needs unique date, description and amount columns. Category is optional.");
  }
  if (!rows.length || rows.length > 1000) throw new Error("Include between 1 and 1,000 transactions.");
  const seen = new Set(existing.map(fingerprint));
  return rows.map(({ line, fields }) => {
    const read = (name: string) => fields[names.indexOf(name)] ?? "";
    const date = read("date");
    const description = read("description");
    const amount = parseAmount(read("amount"));
    const rawCategory = read("category");
    const category = available.find((name) => name.toLowerCase() === rawCategory.toLowerCase()) ?? "Other";
    const invalid = fields.length !== names.length
      ? "Column count does not match the header."
      : rowError(date, description, amount);
    if (invalid) return { line, warning: invalid, selected: false };
    const account = accounts.find((name) => name.toLowerCase() === (read("account") || "Unassigned").toLowerCase());
    const type = read("type").toLowerCase() || (amount < 0 ? "refund" : "expense");
    if (!account || !["income", "refund", "expense"].includes(type) || (amount < 0) !== (type === "refund")) {
      return { line, warning: "Check account, type and amount sign.", selected: false };
    }
    const item = { id: crypto.randomUUID(), date, description, amount, category, account, income: type === "income" };
    const key = fingerprint(item);
    const duplicate = seen.has(key);
    seen.add(key);
    const unknownCategory = rawCategory && category === "Other" && rawCategory.toLowerCase() !== "other";
    let warning: string | undefined;
    if (duplicate) warning = "Possible duplicate. Select to include.";
    else if (unknownCategory) warning = "Assigned to Other.";
    return { line, item, warning, selected: !duplicate };
  });
}

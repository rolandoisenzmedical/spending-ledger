import type { Transaction } from "./model";

export type Favorite = {
  description: string;
  amount: number;
  account: string;
  income: boolean;
  category: string;
};

// Copies intentionally omit the original ID, date and recurring bill link.
export function template(item: Transaction): Favorite {
  return {
    description: item.description, amount: item.amount,
    account: item.account ?? "Unassigned", income: Boolean(item.income),
    category: item.category,
  };
}

export function sameFavorite(a: Favorite, b: Favorite) {
  return a.description === b.description && a.amount === b.amount &&
    a.category === b.category && a.income === b.income && a.account === b.account;
}

export function recentCategories(items: Transaction[], today: string) {
  const latest = new Map<string, string>();
  for (const item of items) {
    if (!item.income && item.date <= today && item.date >= (latest.get(item.category) ?? "")) {
      latest.delete(item.category);
      latest.set(item.category, item.date);
    }
  }
  return [...latest].reverse().sort((a, b) => b[1].localeCompare(a[1]))
    .slice(0, 3).map(([name]) => name);
}

// Evaluate products before sums, keeping currency in integer centavos.
export function calculate(input: string) {
  const expression = input.trim().replaceAll("×", "*").replaceAll("÷", "/");
  if (expression.length > 120 || !/^\d+(?:\.\d{1,2})?(?:\s*[-+*/]\s*\d+(?:\.\d{1,2})?)*$/.test(expression)) return NaN;
  const tokens = expression.split(/\s*([-+*/])\s*/);
  let sum = 0;
  let term = 0;
  for (let i = 0; i < tokens.length; i += 2) {
    const cents = Math.round(Number(tokens[i]) * 100);
    if (cents > 100000000) return NaN;
    const op = tokens[i - 1] ?? "+";
    if (op === "*" || op === "/") {
      if (op === "/" && cents === 0) return NaN;
      const value = op === "*" ? Math.abs(term) * cents / 100 : Math.abs(term) * 100 / cents;
      term = Math.sign(term) * Math.round(value);
    } else {
      sum += term;
      term = op === "-" ? -cents : cents;
    }
    if (!Number.isSafeInteger(term) || !Number.isSafeInteger(sum)) return NaN;
  }
  const amount = sum + term;
  return amount > 0 && amount <= 100000000 ? amount : NaN;
}

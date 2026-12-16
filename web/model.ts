export type Period = "week" | "month";
export type Transaction = {
  id: string;
  income?: boolean;
  account?: string;
  occurrence?: string | null;
  date: string;
  description: string;
  amount: number;
  category: string;
};

export type Category = {
  name: string;
  weekly_budget: number;
  monthly_budget: number;
  spent: number;
  prior: number;
};

export type Dashboard = { settings?: Settings; transactions: Transaction[]; categories: Category[] };

export const categoryNames = ["Food", "Transport", "Bills", "Shopping", "Other"];
const pesoFormatter = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

export function money(centavos: number) {
  return pesoFormatter.format(centavos / 100);
}

export function dateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")].join("-");
}

export function addDays(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

export function bounds(period: Period, today: Date) {
  const weekday = (today.getDay() + 6) % 7;
  const offset = period === "week" ? weekday : today.getDate() - 1;
  const start = addDays(today, -offset);
  const previous = period === "week" ? addDays(start, -7) :
    new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const previousEnd = addDays(previous, offset);
  const endBeforeStart = addDays(start, -1);
  return { start, today, previous, previousEnd: previousEnd < start ? previousEnd : endBeforeStart };
}

export function inRange(date: string, from: Date, to: Date) {
  return date >= dateKey(from) && date <= dateKey(to);
}

export function parseAmount(input: string) {
  const value = input.trim();
  if (!/^[+-]?\d+(\.\d{1,2})?$/.test(value)) return NaN;
  const cents = Math.round(Number(value) * 100);
  return cents !== 0 && Math.abs(cents) <= 100000000 ? cents : NaN;
}

export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-01-01") return false;
  const date = new Date(value + "T12:00:00");
  return !Number.isNaN(date.getTime()) && dateKey(date) === value;
}

export const accounts = ["Bank", "GCash", "Cash", "Unassigned"];
export type Bill = {
  id: string;
  description: string;
  amount: number;
  account: string;
  day: number;
  start: string;
  end?: string;
};
export type Settings = { bills: Bill[]; limits: Record<string, number> };

export function readSettings(value: unknown): Settings {
  if (value === undefined) return { bills: [], limits: {} };
  const settings = value as Settings;
  const positive = (n: number) => Number.isInteger(n) && n > 0 && n <= 100000000;
  const month = (s: string) => typeof s === "string" && validDate(s + "-01");
  const ids = new Set<string>();
  if (!Array.isArray(settings?.bills) || !settings.limits || typeof settings.limits !== "object"
    || Array.isArray(settings.limits) || Object.entries(settings.limits).some(([key, n]) => !month(key) || !positive(n))) {
    throw new Error("Invalid monthly settings.");
  }
  for (const bill of settings.bills) {
    if (!bill || typeof bill.id !== "string" || !bill.id || ids.has(bill.id)
      || typeof bill.description !== "string" || !bill.description.trim() || bill.description.length > 120
      || !positive(bill.amount) || !accounts.includes(bill.account)
      || !Number.isInteger(bill.day) || bill.day < 1 || bill.day > 31 || !month(bill.start)
      || (bill.end !== undefined && (!month(bill.end) || bill.end < bill.start))) {
      throw new Error("Invalid recurring bill.");
    }
    ids.add(bill.id);
  }
  return settings;
}

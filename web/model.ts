import type { Favorite } from "./shortcuts";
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
export type Goal = { id: string; name: string; target: number; saved: number };
export type Transfer = { id: string; date: string; from: string; to: string; amount: number };
export type Payday = { first: number; second: number; amount: number };
export type Settings = { favorites?: Favorite[]; payday?: Payday; goals?: Goal[]; transfers?: Transfer[]; bills: Bill[]; limits: Record<string, number> };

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
  const p = settings.payday;
  if (p && (!positive(p.amount) || !positive(p.first) || !positive(p.second)
    || p.first >= p.second || p.second > 31)) throw new Error("Invalid payday plan.");
  if (!Array.isArray(settings.goals ?? []) || !Array.isArray(settings.transfers ?? [])) throw new Error("Invalid plans.");
  for (const goal of settings.goals ?? []) {
    if (!goal || typeof goal.id !== "string" || ids.has(goal.id) || typeof goal.name !== "string"
      || !goal.name.trim() || goal.name.length > 40 || !positive(goal.target)
      || !(goal.saved === 0 || positive(goal.saved))) throw new Error("Invalid savings goal.");
    ids.add(goal.id);
  }
  for (const t of settings.transfers ?? []) {
    if (!t || typeof t.id !== "string" || ids.has(t.id) || !validDate(t.date) || !positive(t.amount)
      || !accounts.includes(t.from) || !accounts.includes(t.to) || t.from === t.to) throw new Error("Invalid transfer.");
    ids.add(t.id);
  }
  if (settings.favorites !== undefined && (!Array.isArray(settings.favorites) ||
    settings.favorites.some(f => !f || typeof f.description !== "string" || !f.description.trim()
      || f.description.length > 120 || typeof f.income !== "boolean" || !accounts.includes(f.account)
      || typeof f.category !== "string" || !Number.isInteger(f.amount)
      || !positive(Math.abs(f.amount)) || (f.income && f.amount < 0)))) {
    throw new Error("Invalid favorite transaction.");
  }
  return settings;
}

export function budgetAlerts(data: Dashboard, period: Period, today: Date) {
  const { start } = bounds(period, today);
  const totals = new Map<string, number>();
  let spent = 0;
  for (const row of data.transactions) {
    if (row.income || !inRange(row.date, start, today)) continue;
    spent += row.amount;
    totals.set(row.category, (totals.get(row.category) ?? 0) + row.amount);
  }
  const rows = data.categories.map(c => ({
    name: c.name, used: totals.get(c.name) ?? 0,
    limit: period === "week" ? c.weekly_budget : c.monthly_budget,
  }));
  const override = period === "month" ? data.settings?.limits[dateKey(today).slice(0, 7)] : undefined;
  rows.push({ name: "Overall", used: spent, limit: override ?? rows.reduce((n, c) => n + c.limit, 0) });
  return rows.filter(r => r.used > 0 && r.used >= r.limit)
    .map(r => ({ ...r, period, over: r.used > r.limit,
      message: r.used > r.limit ? money(r.used - r.limit) + " over" :
        r.used === r.limit ? "Limit reached" : money(r.limit - r.used) + " left" }));
}

export function paydayStatus(p: Payday, rows: Transaction[], today: Date) {
  const dates: Date[] = [];
  for (const offset of [-1, 0, 1]) {
    const end = new Date(today.getFullYear(), today.getMonth() + offset + 1, 0);
    for (const d of [p.first, p.second]) {
      dates.push(new Date(end.getFullYear(), end.getMonth(), Math.min(d, end.getDate())));
    }
  }
  const i = dates.findIndex(d => d > today);
  const start = dates[i - 1];
  const used = rows.filter(r => !r.income && inRange(r.date, start, today)).reduce((n,r) => n + r.amount, 0);
  return { start, end: addDays(dates[i], -1), used, limit: p.amount, name: "Payday", period: "pay cycle",
    over: used > p.amount, message: used > p.amount ? money(used - p.amount) + " over" :
      used === p.amount ? "Limit reached" : money(p.amount - used) + " left" };
}

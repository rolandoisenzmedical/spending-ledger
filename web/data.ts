import { accounts, readSettings, categoryNames, dateKey, validDate } from "./model";
import type { Dashboard, Period, Transaction } from "./model";
import { emptyLedger, seed } from "./sample-data";

const demoKey = "portfolio-spending-ledger-v1";
const personalKey = "portfolio-spending-ledger-personal-v1";

export function localDashboard(today: Date, personal: boolean): Dashboard {
  const stored = localStorage.getItem(personal ? personalKey : demoKey);
  if (stored) return personal ? readBackup(stored) : JSON.parse(stored);
  return personal ? emptyLedger() : seed(today);
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch("/api/" + path, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(typeof error?.detail === "string" ? error.detail : "The server couldn’t complete the request.");
  }
  return response.json();
}

export function saveLocalDashboard(data: Dashboard, personal: boolean) {
  localStorage.setItem(personal ? personalKey : demoKey, JSON.stringify(personal ? backup(data) : data));
}

export function backup(data: Dashboard) {
  return { version: 2, settings: data.settings, transactions: data.transactions, categories: data.categories };
}

function validAmount(amount: unknown): amount is number {
  return typeof amount === "number" && Number.isInteger(amount) && Math.abs(amount) <= 100000000;
}

export function readBackup(text: string): Dashboard {
  const data = JSON.parse(text);
  if (![1, 2].includes(data?.version) || !Array.isArray(data.transactions) || !Array.isArray(data.categories)) {
    throw new Error("Choose a Spending Ledger backup file.");
  }

  const names: string[] = data.categories.map((c: { name: string }) => c?.name);
  if (categoryNames.some(n => !names.includes(n)) || names.some(n => typeof n !== "string"
    || !validCategory(n)) || new Set(names.map(n => n.toLowerCase())).size !== names.length) {
    throw new Error("Invalid or duplicate categories.");
  }
  const ids = new Set<string>();
  const occurrences = new Set<string>();
  const transactions = data.transactions.map((item: Partial<Transaction> | null) => {
    if (typeof item?.id !== "string" || !item.id || ids.has(item.id)
      || typeof item.date !== "string" || !validDate(item.date)
      || typeof item.description !== "string" || !item.description.trim() || item.description.length > 120
      || !validAmount(item.amount) || item.amount === 0 || !names.includes(item.category as string)) {
      throw new Error("The backup contains an invalid or repeated transaction.");
    }
    ids.add(item.id);
    const { id, date, description, amount, category } = item;
    const { income = false, account = "Unassigned", occurrence } = item;
    if (typeof income !== "boolean" || (income && amount < 0) || !accounts.includes(account)
      || (occurrence != null && (typeof occurrence !== "string" || !occurrence || occurrences.has(occurrence)))) {
      throw new Error("Invalid account, income or duplicate bill payment.");
    }
    if (occurrence) occurrences.add(occurrence);
    return { id, date, description, amount, category, account, income, occurrence };
  });

  const categories = names.map((name) => {
    const matches = data.categories.filter((row: { name?: string } | null) => row?.name === name);
    const budget = matches[0];
    if (matches.length !== 1 || !validAmount(budget.weekly_budget) || budget.weekly_budget < 0
      || !validAmount(budget.monthly_budget) || budget.monthly_budget < 0) {
      throw new Error("The backup contains missing or invalid category budgets.");
    }
    return { name, weekly_budget: budget.weekly_budget, monthly_budget: budget.monthly_budget, spent: 0, prior: 0 };
  });
  const settings = readSettings(data.settings);
  if (settings.favorites?.some(f => !names.includes(f.category))) throw new Error("Unknown favorite category.");
  return { transactions, categories, settings };
}

export function fetchDashboard(period: Period, today: Date) {
  return api<Dashboard>("dashboard?as_of=" + dateKey(today) + "&period=" + period);
}

export function validCategory(name: string) {
  return /^[\p{L}\p{N}][\p{L}\p{N} &()._-]{0,31}$/u.test(name)
    && name === name.trim() && !["income", "overall", "monthlylimit"].includes(name.toLowerCase());
}

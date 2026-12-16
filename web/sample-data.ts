import { accounts, addDays, categoryNames, dateKey } from "./model";
import type { Dashboard, Transaction } from "./model";

export function seed(today: Date): Dashboard {
  const transactions: Transaction[] = [];
  const entries = [
    ["Groceries", 184500, "Food"], ["Jeepney and train", 12800, "Transport"],
    ["Internet bill", 149900, "Bills"], ["Lunch", 23500, "Food"],
    ["Running shoes", 205000, "Shopping"], ["Coffee", 15500, "Food"],
    ["Ride home", 38700, "Transport"], ["Store refund", -49000, "Shopping"],
    ["Mobile load", 19900, "Bills"], ["Household supplies", 62900, "Other"],
    ["Market groceries", 86000, "Food"], ["Train fare", 8900, "Transport"],
  ] as const;
  for (let day = 0; day < 64; day++) {
    if (day % 5 === 4) continue;
    const [description, amount, category] = entries[day % entries.length];
    transactions.push({ id: "sample-" + day, date: dateKey(addDays(today, -day)), description, amount, category, account: accounts[day % 3] });
  }
  for (let offset = 0; offset < 2; offset++) {
    transactions.push({ id: "salary-" + offset, description: "Salary", category: "Other", income: true,
      date: dateKey(new Date(today.getFullYear(), today.getMonth() - offset, 1)), amount: 3200000, account: "Bank" });
  }
  return { ...emptyLedger(), transactions, settings: { limits: {}, bills: [
    { id: "sample-rent", description: "Rent", account: "Bank", day: 20, amount: 850000, start: dateKey(today).slice(0, 7) },
  ] } };
}

export function emptyLedger(): Dashboard {
  const weekly = [250000, 150000, 200000, 125000, 100000];
  return {
    transactions: [],
    categories: categoryNames.map((name, i) => ({
      name, weekly_budget: weekly[i], monthly_budget: weekly[i] * 4, spent: 0, prior: 0,
    })),
  };
}

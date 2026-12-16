import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { previewCsv } from "./csv";
import type { Preview } from "./csv";
import { transactionCsv } from "./transaction-csv";
import { api, backup, fetchDashboard, localDashboard, readBackup, saveLocalDashboard } from "./data";
import { accounts, readSettings, bounds, categoryNames, dateKey, inRange, money, parseAmount } from "./model";
import type { Bill, Settings, Dashboard, Period, Transaction } from "./model";
import { seed } from "./sample-data";
import { SpendingChart } from "./SpendingChart";

const actual = new Date();
const thisMonth = dateKey(actual).slice(0, 7);
const personal = new URLSearchParams(location.search).get("mode") === "personal";
const percent = new Intl.NumberFormat("en-PH", { style: "percent", maximumFractionDigits: 1 });
const dates = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric" });
const empty = { transactions: [], categories: [] };
const pageSize = 25;

function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); close(); }}>
    <div className="dialog-head"><h2 id="dialog-title">{title}</h2><button type="button" onClick={close}>Close</button></div>
    {children}
  </dialog>;
}

export function App() {
  const [period, setPeriod] = useState<Period>("month");
  const [month, setMonth] = useState(thisMonth);
  const [wallet, setWallet] = useState("");
  const [incomeEntry, setIncomeEntry] = useState(false);
  const end = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0);
  const today = month === thisMonth ? actual : end;
  const [backend, setBackend] = useState<boolean | null>(null);
  const [data, setData] = useState<Dashboard>(empty);
  const [dbPeriod, setDbPeriod] = useState<Period | null>(null);
  const [modal, setModal] = useState<"entry" | "bill" | "import" | "budget" | null>(null);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<Preview[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [storageError, setStorageError] = useState(false);

  useEffect(() => {
    const onLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
    const start = async () => {
      const result = onLoopback ? await api<{ database: string }>("mode").catch(() => null) : null;
      if (result?.database === "postgresql") setBackend(true);
      else {
        try {
          setData(localDashboard(actual, personal));
        } catch {
          if (personal) {
            setStorageError(true);
            setError("Spending Ledger could not read this browser’s saved data. You can restore from a backup.");
          } else {
            setData(seed(actual));
          }
        }
        setBackend(false);
      }
    };
    void start();
  }, []);

  async function load(next: Period) {
    const fresh = await fetchDashboard(next, today);
    setData(fresh);
    setDbPeriod(next);
  }

  useEffect(() => {
    if (!backend) return;
    let active = true;
    fetchDashboard(period, today).then((fresh) => {
      if (active) { setData(fresh); setDbPeriod(period); }
    }).catch((failure: Error) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [backend, period, month]);

  function persist(next: Dashboard) {
    saveLocalDashboard(next, personal);
    setData(next);
  }

  function open(next: typeof modal, item: Transaction | null = null) {
    setError("");
    setEditing(item);
    setIncomeEntry(Boolean(item?.income));
    setPreview([]);
    setModal(next);
  }

  async function mutate(action: () => Promise<void>, success: string) {
    setBusy(true);
    setError("");
    try {
      await action();
      setModal(null);
      setNotice(success);
      if (backend) await load(period);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The changes could not be saved.");
    } finally { setBusy(false); }
  }

  function saveEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const description = String(fields.get("description")).trim();
    const amount = parseAmount(String(fields.get("amount")));
    if (!description || !Number.isFinite(amount) || amount < 0) {
      setError("Enter a description and a positive amount with up to two decimal places.");
      return;
    }
    const item = { id: editing?.id ?? crypto.randomUUID(), description,
      account: String(fields.get("account")), income: incomeEntry, occurrence: editing?.occurrence,
      date: String(fields.get("date")), category: incomeEntry ? "Other" : editing?.occurrence ? "Bills" : String(fields.get("category")),
      amount: fields.get("type") === "refund" ? -amount : amount };
    void mutate(async () => {
      if (backend) {
        if (editing) await api("transactions/" + item.id, "PUT", item);
        else await api("transactions", "POST", [item]);
      } else persist({ ...data, transactions: [...data.transactions.filter((row) => row.id !== item.id), item] });
    }, editing ? "Transaction updated." : "Transaction added.");
  }

  const range = bounds(period, today);
  const settings = readSettings(data.settings);
  const scoped = data.transactions.filter((row) => !wallet || (row.account ?? "Unassigned") === wallet);
  const expenses = scoped.filter((row) => !row.income);
  const current = expenses.filter((item) => inRange(item.date, range.start, today));
  const previous = expenses.filter((item) => inRange(item.date, range.previous, range.previousEnd));
  const total = (items: Transaction[]) => items.reduce((sum, item) => sum + item.amount, 0);
  const categories = data.categories.map((category) => ({
    ...category,
    target: period === "week" ? category.weekly_budget : category.monthly_budget,
    spent: backend && !wallet ? category.spent : total(current.filter((item) => item.category === category.name)),
    prior: backend && !wallet ? category.prior : total(previous.filter((item) => item.category === category.name)),
  })).sort((a, b) => b.spent - a.spent || a.name.localeCompare(b.name));
  const grossByCategory = categoryNames.map((name) => ({
    name,
    amount: total(current.filter((item) => item.category === name && item.amount > 0)),
  })).filter((category) => category.amount > 0).sort((a, b) => b.amount - a.amount);
  const gross = grossByCategory.reduce((sum, category) => sum + category.amount, 0);
  const spent = categories.reduce((sum, category) => sum + category.spent, 0);
  const target = categories.reduce((sum, category) => sum + category.target, 0);
  const change = spent - categories.reduce((sum, category) => sum + category.prior, 0);
  const biggestIncrease = [...categories].sort((a, b) => (b.spent - b.prior) - (a.spent - a.prior))[0];
  const query = search.trim().toLocaleLowerCase();
  const invalidDates = Boolean(from && to && from > to);
  const hasFilters = Boolean(filter || query || from || to);
  const matching = invalidDates ? [] : scoped.filter((item) =>
    (!filter || (item.income ? "Income" : item.category) === filter) &&
    (!query || item.description.toLocaleLowerCase().includes(query)) &&
    (!from || item.date >= from) && (!to || item.date <= to),
  ).sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description) || a.id.localeCompare(b.id));
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const firstRow = (currentPage - 1) * pageSize;
  const visible = matching.slice(firstRow, firstRow + pageSize);
  const income = total(scoped.filter((row) => row.income && inRange(row.date, range.start, today)));
  const allSpent = total(data.transactions.filter((row) => !row.income && inRange(row.date, range.start, today)));
  const budget = period === "month" ? settings.limits[month] ?? target : target;
  const remaining = budget - allSpent;
  const ready = (backend === false && !storageError) || (backend && dbPeriod === period);

  function saveSettings(next: Settings, message: string) {
    void mutate(async () => {
      if (backend) await api("settings", "PUT", next);
      else persist({ ...data, settings: next });
    }, message);
  }

  function addBill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const bill = {
      id: crypto.randomUUID(), start: month, description: String(fields.get("description")).trim(),
      amount: parseAmount(String(fields.get("amount"))), day: Number(fields.get("day")),
      account: String(fields.get("account")),
    };
    if (!bill.description || !(bill.amount > 0)) return setError("Enter a bill name and positive amount.");
    saveSettings({ ...settings, bills: [...settings.bills, bill] }, "Monthly bill added.");
  }

  function togglePayment(bill: Bill, due: string, payment?: Transaction) {
    if (payment && !confirm("Remove this payment from transactions and mark the bill unpaid?")) return;
    void mutate(async () => {
      if (payment) {
        if (backend) await api("transactions/" + payment.id, "DELETE");
        else persist({ ...data, transactions: data.transactions.filter((item) => item.id !== payment.id) });
        return;
      }
      const item = { id: crypto.randomUUID(), category: "Bills", description: bill.description,
        date: due > dateKey(actual) ? dateKey(actual) : due, amount: bill.amount,
        account: bill.account, occurrence: bill.id + ":" + month };
      if (backend) await api("transactions", "POST", [item]);
      else persist({ ...data, transactions: [...data.transactions, item] });
    }, payment ? "Payment removed." : "Payment recorded in Bills.");
  }

  function download(content: string, type: string, filename: string) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function clearFilters() {
    setFilter("");
    setSearch("");
    setFrom("");
    setTo("");
    setPage(1);
  }

  function filterBudget(name: string) {
    const selected = filter === name && from === dateKey(range.start) && to === dateKey(today);
    setFilter(selected ? "" : name);
    setFrom(selected ? "" : dateKey(range.start));
    setTo(selected ? "" : dateKey(today));
    setPage(1);
  }

  async function restoreBackup(file: File) {
    setError("");
    setNotice("");
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("Choose a backup file under 20 MB.");
      const restored = readBackup(await file.text());
      if (!window.confirm("Replace this browser’s personal ledger and budgets with the backup?")) return;
      persist(restored);
      setStorageError(false);
      clearFilters();
      setWallet("");
      setNotice("Personal ledger restored.");
    } catch (failure) {
      setError(failure instanceof SyntaxError ? "This file is not a valid JSON backup." :
        failure instanceof Error ? failure.message : "The backup could not be restored.");
    }
  }
  const choosePeriod = (value: Period) => { setError(""); setPeriod(value); if (value === "week") { setMonth(thisMonth); setFrom(""); setTo(""); setPage(1); } };
  const close = () => { if (!busy) open(null); };

  return <main className="shell">
    <header className="mast">
      <div className="brand"><span className="brand-icon" aria-hidden="true">₱</span><span>Spending Ledger</span></div>
      <div className="mode">
        <span>{backend === null ? "Connecting" : backend ? "Local database" : personal ? "Personal · browser storage" : "Demo · sample data"}</span>
        {backend === false && <a href={personal ? "?" : "?mode=personal"}>{personal ? "Sample demo" : "Open personal ledger"}</a>}
      </div>
    </header>
    <div className="page-head">
      <div><h1>Spending overview</h1><p>{dates.format(range.start)} – {dates.format(today)}, {today.getFullYear()}</p></div>
      <div className="actions">
        <button disabled={!ready || busy} onClick={() => open("import")}>Import CSV</button>
        <button className="primary" disabled={!ready || busy} onClick={() => open("entry")}>＋ Add transaction</button>
      </div>
    </div>
    <div className="toolbar">
      <div className="segmented" aria-label="Reporting period">
        <button aria-pressed={period === "week"} disabled={busy} onClick={() => choosePeriod("week")}>Weekly</button>
        <button aria-pressed={period === "month"} disabled={busy} onClick={() => choosePeriod("month")}>Monthly</button>
      </div>
      <div className="ledger-selectors">
        <label>Report month<input type="month" min="1900-01" max={thisMonth} value={month} disabled={busy}
          onChange={(event) => {
            const value = event.target.value;
            if (!value || value < "1900-01" || value > thisMonth || !event.target.validity.valid) return;
            if (value !== month) setDbPeriod(null);
            setFrom(value + "-01");
            setTo(dateKey(new Date(Number(value.slice(0, 4)), Number(value.slice(5)), 0)));
            setMonth(value);
            setPeriod("month");
            setPage(1);
          }} /></label>
        <label>Account<select value={wallet} onChange={(event) => { setWallet(event.target.value); setPage(1); }}>
          <option value="">All accounts</option>{accounts.map((name) => <option key={name}>{name}</option>)}
        </select></label>
      </div>
    </div>
    {backend === false && personal && <section className="backup-bar" aria-label="Personal ledger backups">
      <p>Records stay in this browser. Download a backup to keep a copy or move to another device.</p>
      <div className="actions">
        <button disabled={!ready || busy} onClick={() => download(JSON.stringify(backup(data), null, 2), "application/json", "spending-ledger-" + dateKey(new Date()) + ".json")}>Download backup</button>
        <label className="restore-button">
          Restore backup
          <input type="file" accept=".json,application/json" onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void restoreBackup(file);
          }} />
        </label>
      </div>
    </section>}
    {!modal && error && <p className="error" role="alert">{error} {backend && <button onClick={() => void mutate(async () => {}, "Dashboard refreshed.")}>Retry</button>}</p>}
    <div className="notice" role="status">{notice}</div>
    {ready ? <>
      <section className="metrics" aria-label="Spending totals">
        <div><span>Net spending</span><strong>{money(spent)}</strong><small>Expenses minus refunds</small></div>
        <div><span>Income</span><strong>{money(income)}</strong><small>{wallet || "All accounts"}</small></div>
        <div><span>Cash flow</span><strong>{money(income - spent)}</strong><small>Income minus net spending</small></div>
      </section>
      <section className="finance-panel">
        <div className="section-head"><div><h2>{money(Math.abs(remaining))} {remaining < 0 ? "over budget" : "left"}</h2>
          <p>All accounts · {money(allSpent)} of {money(budget)} for the selected {period}</p></div>
          <button disabled={busy} onClick={() => open("budget")}>Edit budgets</button>
        </div>
        <progress aria-label="Overall budget used" max={Math.max(1, budget)} value={Math.max(0, allSpent)} />
        <div className="comparison">
        <div><span>Change vs. last {period} </span><strong className={change > 0 ? "worse" : ""}>{change > 0 ? "+" : ""}{money(change)}</strong><small> Through the same day</small></div></div>
      </section>
      <div className="dashboard-grid">
        <section className="trend">
          <div className="section-head"><div><h2>Spending trend</h2><p>Running total through the period</p></div></div>
          <SpendingChart rows={current} prior={previous} period={period} today={today} />
          <div className="legend"><span>Current {period}</span><span>Previous {period}</span></div>
        </section>
        <section className="budgets">
          <div className="section-head"><h2>Category budgets</h2></div>
          {categories.map((category) => <button className="category" key={category.name}
            aria-pressed={filter === category.name && from === dateKey(range.start) && to === dateKey(today)}
            onClick={() => filterBudget(category.name)}>
            <span><b>{category.name}</b><span>{money(category.spent)} <small>/ {money(category.target)}</small></span></span>
            <progress className={category.spent > category.target ? "over" : ""}
              max={Math.max(1, category.target)} value={Math.max(0, category.spent)}
              aria-label={category.name + " budget used"} />
          </button>)}
          {biggestIncrease && biggestIncrease.spent > biggestIncrease.prior &&
            <p className="insight"><b>{biggestIncrease.name}</b> had the largest increase, up {money(biggestIncrease.spent - biggestIncrease.prior)} from last {period}.</p>}
        </section>
      </div>
      <section className="spending-breakdown" aria-labelledby="spending-breakdown-title">
        <div className="section-head"><div>
          <h2 id="spending-breakdown-title">Spending by category</h2>
          <p>Expenses before refunds · {wallet || "All accounts"}</p>
        </div></div>
        {gross > 0 ? <div className="spending-breakdown-body">
          <div className="spending-donut">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <g transform="rotate(-90 60 60)">
              {grossByCategory.map((category, index) => {
                const share = category.amount / gross * 100;
                const offset = grossByCategory.slice(0, index).reduce((sum, item) => sum + item.amount, 0) / gross * 100;
                return <circle key={category.name} className={"spending-color-" + index}
                  cx="60" cy="60" r="48" pathLength="100" fill="none" strokeWidth="20"
                  strokeDasharray={share + " " + (100 - share)} strokeDashoffset={-offset} />;
              })}
              </g>
            </svg>
            <div><strong>{money(gross)}</strong><small>Total expenses</small></div>
          </div>
          <ul className="spending-breakdown-legend">
            {grossByCategory.map((category, index) => <li key={category.name}>
              <span className={"spending-key spending-color-" + index} aria-hidden="true" />
              <span>{category.name}</span>
              <strong>{money(category.amount)}</strong>
              <span>{percent.format(category.amount / gross)}</span>
            </li>)}
          </ul>
        </div> : <p className="empty">Add an expense in this period to see the category breakdown.</p>}
      </section>
      {period === "month" && <section className="finance-panel">
        <div className="section-head"><h2>Recurring bills</h2><button disabled={busy} onClick={() => open("bill")}>Add bill</button></div>
        {settings.bills.filter((bill) => bill.start <= month && (!bill.end || month < bill.end)
          && (!wallet || bill.account === wallet)).map((bill) => {
          const due = month + "-" + String(Math.min(end.getDate(), bill.day)).padStart(2, "0");
          const payment = data.transactions.find((row) => row.occurrence === bill.id + ":" + month);
          return <div className="bill-row" key={bill.id}>
            <div><b>{bill.description} · {money(payment?.amount ?? bill.amount)}</b>
              <p>{bill.account} · {payment ? "Paid " + payment.date : "Due " + due}</p></div>
            <div className="actions">
              <button disabled={busy} onClick={() => togglePayment(bill, due, payment)}>{payment ? "Undo payment" : "Mark paid"}</button>
              {!bill.end && <button disabled={busy} onClick={() => {
                if (!confirm("Stop this bill from the selected month onward? Recorded transactions will stay.")) return;
                saveSettings({ ...settings, bills: settings.bills.map((item) => item.id === bill.id ? { ...item, end: month } : item) }, "Bill stopped.");
              }}>Stop recurring</button>}
            </div>
          </div>;
        })}
      </section>}
      <section className="transactions">
        <div className="section-head">
          <div><h2>Transactions</h2>
            <p role="status">{matching.length} {matching.length === 1 ? "entry" : "entries"}{hasFilters ? " matching" : ""}</p>
          </div>
          <div className="actions">
            {hasFilters && <button onClick={clearFilters}>Clear filters</button>}
            <button disabled={!matching.length} onClick={() => download(
              transactionCsv(matching), "text/csv;charset=utf-8", "spending-ledger-" + dateKey(new Date()) + ".csv",
            )}>Export CSV</button>
          </div>
        </div>
        <div className="transaction-filters" role="group" aria-label="Transaction filters">
          <label>Search description<input type="search" value={search} onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }} /></label>
          <label>Category<select value={filter} onChange={(event) => {
            setFilter(event.target.value);
            setPage(1);
          }}>
            <option value="">All categories</option><option>Income</option>
            {categoryNames.map((name) => <option key={name}>{name}</option>)}
          </select></label>
          <label>From<input type="date" value={from} aria-invalid={invalidDates} onChange={(event) => {
            setFrom(event.target.value);
            setPage(1);
          }} /></label>
          <label>To<input type="date" value={to} aria-invalid={invalidDates} onChange={(event) => {
            setTo(event.target.value);
            setPage(1);
          }} /></label>
        </div>
        {invalidDates && <p className="error" role="alert">The end date must be on or after the start date.</p>}
        {visible.length ? <div className="table-wrap"><table>
          <thead><tr><th>Date</th><th>Description</th><th>Category</th><th className="numeric">Amount</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{visible.map((item) => <tr key={item.id}><td>{item.date}</td><td>{item.description}<small className="account-note">{item.account ?? "Unassigned"} · {item.income ? "Income" : item.amount < 0 ? "Refund" : "Expense"}</small></td>
            <td><span className="tag">{item.income ? "Income" : item.category}</span></td>
            <td className={"numeric " + (item.income || item.amount < 0 ? "refund" : "")}>{item.income ? "+" : ""}{money(item.amount)}</td>
            <td><button className="quiet" aria-label={"Edit " + item.description} onClick={() => open("entry", item)}>Edit</button></td></tr>)}</tbody>
        </table></div> : !invalidDates && <p className="empty">{hasFilters ? "No transactions match these filters." : "Add a transaction or import a CSV to start tracking spending."}</p>}
        {pageCount > 1 && <nav className="transaction-pages" aria-label="Transaction pages">
          <span>{firstRow + 1}–{firstRow + visible.length} of {matching.length}</span>
          <div className="actions">
            <button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
            <button disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
          </div>
        </nav>}
      </section>
    </> : !storageError && <p role="status">Loading spending data…</p>}
    {modal && <Modal title={modal === "bill" ? "Add monthly bill" : modal === "entry" ? editing ? "Edit transaction" : "Add transaction" : modal === "budget" ? "Edit " + period + "ly budgets" : "Import transactions"} close={close}>
      {error && <p className="error" role="alert">{error}</p>}
      {modal === "bill" && <form onSubmit={addBill}>
        <label>Bill name<input name="description" required maxLength={120} /></label>
        <label>Amount (PHP)<input type="number" name="amount" required min=".01" max="1000000" step=".01" /></label>
        <label>Due day of each month<input type="number" name="day" min="1" max="31" required /></label>
        <label>Account<select name="account" defaultValue={wallet || "Bank"}>{accounts.map((name) => <option key={name}>{name}</option>)}</select></label>
        <p>Starts {month}. Mark paid to record an expense.</p>
        <button className="primary" disabled={busy}>Save bill</button>
      </form>}
      {modal === "entry" && <form onSubmit={saveEntry}>
        <label>Description<input name="description" required maxLength={120} defaultValue={editing?.description} /></label>
        <div className="form-grid">
          <label>Date<input name="date" type="date" required min="1900-01-01" max="9999-12-31" defaultValue={editing?.date ?? dateKey(today)} /></label>
          <label>Amount (PHP)<input name="amount" type="number" required min=".01" max="1000000" step=".01" defaultValue={editing ? Math.abs(editing.amount) / 100 : undefined} /></label>
          <label>Account<select name="account" defaultValue={editing ? editing.account ?? "Unassigned" : wallet || "Bank"}>{accounts.map((name) => <option key={name}>{name}</option>)}</select></label>
          <label>Category<select disabled={incomeEntry || !!editing?.occurrence} name="category" defaultValue={editing?.category}>{categoryNames.map((name) => <option key={name}>{name}</option>)}</select></label>
          <label>Type<select name="type" disabled={!!editing?.occurrence} onChange={(event) => setIncomeEntry(event.target.value === "income")} defaultValue={editing?.income ? "income" : editing && editing.amount < 0 ? "refund" : "expense"}><option value="expense">Expense</option><option value="refund">Refund</option><option value="income">Income</option></select></label>
        </div>
        <div className="form-actions">
          {editing && <button type="button" className="danger" disabled={busy} onClick={() => {
            if (!confirm("Delete this transaction?")) return;
            void mutate(async () => {
              if (backend) await api("transactions/" + editing.id, "DELETE");
              else persist({ ...data, transactions: data.transactions.filter((item) => item.id !== editing.id) });
            }, "Transaction deleted.");
          }}>Delete</button>}
          <button className="primary" disabled={busy}>Save transaction</button>
        </div>
      </form>}
      {modal === "budget" && <form onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const limits = { ...settings.limits };
        if (period === "month") {
          if (fields.get("monthlyLimit")) limits[month] = Math.round(Number(fields.get("monthlyLimit")) * 100);
          else delete limits[month];
        }
        const candidate = data.categories.map((category) => ({ ...category,
          [period === "week" ? "weekly_budget" : "monthly_budget"]: Math.round(Number(fields.get(category.name)) * 100),
        }));
        void mutate(async () => {
          if (backend) {
            const payload = Object.fromEntries(candidate.map((category) => [category.name,
              period === "week" ? category.weekly_budget : category.monthly_budget]));
            const query = period === "month" ? "?month=" + month + "&limit=" + (limits[month] ?? 0) : "";
            await api("budgets/" + period + query, "PUT", payload);
          } else persist({ ...data, categories: candidate, settings: { ...settings, limits } });
        }, "Budgets updated.");
      }}>
        {period === "month" && <label>Overall limit for {month} (PHP)
          <input type="number" name="monthlyLimit" step=".01" min=".01" max="1000000"
            placeholder="Use category total" defaultValue={settings.limits[month] ? settings.limits[month] / 100 : ""} />
        </label>}
        <p>Category limits apply to every {period}.</p>
        {categories.map((category) => <label key={category.name}>{category.name}<input name={category.name} type="number"
          required min="0" max="1000000" step=".01" defaultValue={category.target / 100} /></label>)}
        <div className="form-actions"><button className="primary" disabled={busy}>Save budgets</button></div>
      </form>}
      {modal === "import" && <div>
        <p>Use columns named <code>date,description,amount</code> and optionally <code>category</code>. Use YYYY-MM-DD dates and negative amounts for refunds. Optional type and account columns support income and multiple accounts.</p>
        <a download="sample-expenses.csv" href={"data:text/csv;charset=utf-8," + encodeURIComponent(
          "date,description,amount,category\r\n" + dateKey(today) + ",Lunch,195.00,Food\r\n" + dateKey(today) + ",Store refund,-59.00,Shopping\r\n")}>Download sample CSV</a>
        <label>CSV file<input type="file" accept=".csv,text/csv" disabled={busy} onChange={async (event) => {
          const file = event.target.files?.[0];
          setError(""); setPreview([]);
          if (!file) return;
          try {
            if (file.size > 1024 * 1024) throw new Error("Choose a CSV under 1 MB.");
            setPreview(previewCsv(await file.text(), data.transactions));
          } catch (failure) { setError((failure as Error).message); }
        }} /></label>
        {preview.length > 0 && <>
          <p>{preview.filter((row) => row.selected).length} of {preview.length} rows selected</p>
          <div className="preview">{preview.map((row) => <label key={row.line} className="preview-row">
            <input type="checkbox" checked={row.selected} disabled={!row.item || busy} onChange={(event) => {
              const checked = event.target.checked;
              setPreview((rows) => rows.map((item) => item.line === row.line ? { ...item, selected: checked } : item));
            }} />
            <span>{row.item ? row.item.description + (row.item.income ? " · Income" : "") + " · " + row.item.account + " · " + money(row.item.amount) : "Line " + row.line}
              {row.warning && <small>{row.warning}</small>}</span>
          </label>)}</div>
          <div className="form-actions"><button className="primary" disabled={busy || !preview.some((row) => row.selected)} onClick={() => {
            const entries = preview.flatMap((row) => row.selected && row.item ? [row.item] : []);
            void mutate(async () => {
              if (backend) await api("transactions", "POST", entries);
              else persist({ ...data, transactions: [...data.transactions, ...entries] });
            }, entries.length + (entries.length === 1 ? " transaction imported." : " transactions imported."));
          }}>Import selected</button></div>
        </>}
      </div>}
    </Modal>}
  </main>;
}

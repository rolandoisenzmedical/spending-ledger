import { EntryFields } from "./EntryFields";
import { calculate, recentCategories, sameFavorite, template } from "./shortcuts";
import type { Favorite } from "./shortcuts";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { previewCsv } from "./csv";
import type { Preview } from "./csv";
import { transactionCsv } from "./transaction-csv";
import { validCategory, api, backup, fetchDashboard, localDashboard, readBackup, saveLocalDashboard } from "./data";
import { accounts, readSettings, bounds, paydayStatus, budgetAlerts, dateKey, inRange, money as pesos, parseAmount } from "./model";
import type { Bill, Settings, Dashboard, Period, Transaction } from "./model";
import { seed } from "./sample-data";
import { Dashboard as Overview, useDashboard } from "./Dashboard";
import { ThemeSwitch } from "./ThemeSwitch";
import { SpendingChart } from "./SpendingChart";

const personal = new URLSearchParams(location.search).get("mode") === "personal";
const percent = new Intl.NumberFormat("en-PH", { style: "percent", maximumFractionDigits: 1 });
const dates = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric" });
const empty = { transactions: [], categories: [] };
const pageSize = 25;

function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    ref.current?.querySelector<HTMLInputElement>("[data-quick-amount]")?.focus();
  }, []);
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); close(); }}>
    <div className="dialog-head"><h2 id="dialog-title">{title}</h2><button type="button" onClick={close}>Close</button></div>
    {children}
  </dialog>;
}

export function App() {
  const [actual, setActual] = useState(() => new Date());
  const thisMonth = dateKey(actual).slice(0, 7);
  useEffect(() => {
    function refreshDate() {
      const now = new Date();
      if (dateKey(now) === dateKey(actual)) return;
      setMonth(old => old === thisMonth ? dateKey(now).slice(0, 7) : old);
      setActual(now);
    }
    const timer = window.setInterval(refreshDate, 30000);
    window.addEventListener("focus", refreshDate);
    return () => { clearInterval(timer); window.removeEventListener("focus", refreshDate); };
  }, [actual]);
  const [period, setPeriod] = useState<Period>("month");
  const [month, setMonth] = useState(thisMonth);
  const [view, setView] = useState("Overview");
  const [wallet, setWallet] = useState("");
  const [copy, setCopy] = useState<Favorite>();
  const [deleted, setDeleted] = useState<Transaction[]>([]);
  const end = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0);
  const today = month === thisMonth ? actual : end;
  const [backend, setBackend] = useState<boolean | null>(null);
  const [data, setData] = useState<Dashboard>(empty);
  const [dbPeriod, setDbPeriod] = useState<Period | null>(null);
  const [modal, setModal] = useState<"category" | "goal" | "transfer" | "payday" | "entry" | "quick" | "bill" | "import" | "budget" | null>(null);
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
  }, [backend, period, month, actual]);

  function persist(next: Dashboard) {
    saveLocalDashboard(next, personal);
    setData(next);
  }

  function open(next: typeof modal, item: Transaction | null = null, preset?: Favorite) {
    setError("");
    setEditing(item);
    setCopy(preset);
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
    const incomeEntry = fields.get("type") === "income";
    const description = String(fields.get("description")).trim() ||
      (modal === "quick" ? String(fields.get("category")) : "");
    const amount = calculate(String(fields.get("amount")));
    if (!description || !Number.isFinite(amount)) {
      setError("Enter a description and a positive total up to ₱1,000,000.");
      return;
    }
    const item = { id: editing?.id ?? crypto.randomUUID(), description,
      account: String(fields.get("account")), income: incomeEntry, occurrence: editing?.occurrence,
      date: modal === "quick" ? dateKey(actual) : String(fields.get("date")), category: incomeEntry ? "Other" : editing?.occurrence ? "Bills" : String(fields.get("category")),
      amount: fields.get("type") === "refund" ? -amount : amount };
    void mutate(async () => {
      if (backend) {
        if (editing) await api("transactions/" + item.id, "PUT", item);
        else await api("transactions", "POST", [item]);
      } else persist({ ...data, transactions: [...data.transactions.filter((row) => row.id !== item.id), item] });
    }, editing ? "Transaction updated." : `Added ${item.description} · ${money(item.amount)} · ${item.date}.`);
  }

  const range = bounds(period, today);
  const categoryNames = data.categories.map(c => c.name);
  const settings = readSettings(data.settings);
  const favorites = settings.favorites ?? [];
  const recent = recentCategories(data.transactions, dateKey(actual));

  function toggleFavorite(preset: Favorite) {
    const others = favorites.filter(f => !sameFavorite(f, preset));
    const adding = others.length === favorites.length;
    saveSettings({ ...settings, favorites: adding ? [...favorites, preset] : others },
      adding ? "Favorite saved in Quick Add." : "Favorite removed.");
  }

  async function removeEntry(item: Transaction) {
    if (backend) await api("transactions/" + item.id, "DELETE");
    else persist({ ...data, transactions: data.transactions.filter(row => row.id !== item.id) });
    setDeleted(stack => [...stack, item]);
  }

  function undoDelete(item: Transaction) {
    void mutate(async () => {
      if (data.transactions.some(row => row.id === item.id || (item.occurrence && row.occurrence === item.occurrence))) {
        throw new Error("This transaction or bill payment is already recorded.");
      }
      if (backend) {
        const result = await api<{ inserted: number }>("transactions", "POST", [item]);
        if (!result.inserted) throw new Error("This entry already exists. Refresh the dashboard.");
      } else persist({ ...data, transactions: [...data.transactions, item] });
      setDeleted(stack => stack.slice(0, -1));
    }, "Transaction restored.");
  }
  const lastDeleted = deleted.at(-1);
  const isFavorite = (item: Transaction) => favorites.some(f => sameFavorite(f, template(item)));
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

  const [goalId, setGoalId] = useState("");
  const goals = settings.goals ?? [];
  const goal = goals.find(g => g.id === goalId);
  const transfers = settings.transfers ?? [];
  const wallets = accounts.filter(a => a !== "Unassigned");
  const [alertsOn, setAlertsOn] = useState(false);
  const display = useDashboard(backend ? "database" : personal ? "personal" : "demo", categoryNames);
  const masked = display.settings.private;
  const money = (value: number) => masked ? "••••" : pesos(value);
  const redact = (value: string) => masked ? value.replace(/-?₱\s*[\d,.]+/g, "••••") : value;
  const activity = scoped.filter(row => inRange(row.date, range.start, today))
    .sort((a,b) => b.date.localeCompare(a.date)).slice(0,5);
  const notificationKey = "ledger-alerts-" + (backend ? "database" : personal ? "personal" : "demo");
  const supported = typeof Notification !== "undefined" && window.isSecureContext;
  useEffect(() => {
    try { setAlertsOn(supported && Notification.permission === "granted" && localStorage.getItem(notificationKey) === "on"); }
    catch { setAlertsOn(false); }
  }, [notificationKey, supported]);

  async function toggleAlerts() {
    setError("");
    try {
      if (!alertsOn && await Notification.requestPermission() !== "granted") {
        return setError("Allow notifications in browser settings to enable alerts. In-app alerts stay on.");
      }
      if (!alertsOn) new Notification("Spending Ledger", { body: "Budget alerts enabled for this browser." });
      localStorage.setItem(notificationKey, alertsOn ? "off" : "on");
      setAlertsOn(!alertsOn);
    } catch { setError("Browser alerts unavailable here. In-app alerts stay on."); }
  }

  const cycle = settings.payday && paydayStatus(settings.payday, data.transactions, actual);
  const alerts = [...(cycle && cycle.used >= cycle.limit ? [cycle] : []), ...budgetAlerts(data, "week", actual), ...budgetAlerts(data, "month", actual)];
  const lastAlerts = useRef<Map<string, boolean> | null>(null);
  const [popup, setPopup] = useState("");
  useEffect(() => {
    if (!ready) return;
    const before = lastAlerts.current;
    const next = new Map<string, boolean>();
    const messages: string[] = [];
    for (const a of alerts) {
      const key = a.period + "/" + a.name;
      next.set(key, a.over);
      if (before && !before.has(key)) {
        messages.push(a.name + " · " + a.period + " · " + a.message + " (" + money(a.used) + " of " + money(a.limit) + ")");
      }
    }
    lastAlerts.current = next;
    const summary = messages.length > 1 ? `${messages.length} budgets reached their limits. See Budget alerts in Overview.` : messages[0] || "";
    setPopup(summary);
    if (messages.length && alertsOn) {
      try { new Notification("Spending Ledger · Budget alert", { body: redact(summary) }); }
      catch { setAlertsOn(false); setError("Browser notification failed. Check site permissions."); }
    }
  }, [data, ready, alertsOn, actual]);
  useEffect(() => {
    if (!popup) return;
    const timer = window.setTimeout(() => setPopup(""), 9000);
    return () => window.clearTimeout(timer);
  }, [popup]);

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
        await removeEntry(payment);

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
    setView("Transactions");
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
      setDeleted([]);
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

  const breakdown = <section className="spending-breakdown" aria-labelledby="spending-breakdown-title">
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
                return <circle key={category.name} className={display.color(category.name)}
                  cx="60" cy="60" r="48" pathLength="100" fill="none" strokeWidth="20"
                  strokeDasharray={share + " " + (100 - share)} strokeDashoffset={-offset} />;
              })}
              </g>
            </svg>
            <div><strong>{money(gross)}</strong><small>Total expenses</small></div>
          </div>
          <ul className="spending-breakdown-legend">
            {grossByCategory.map(category => <li key={category.name}>
              <span className={"spending-key " + display.color(category.name)} aria-hidden="true" />
              <span>{display.badge(category.name)}{category.name}</span>
              <strong>{money(category.amount)}</strong>
              <span>{percent.format(category.amount / gross)}</span>
            </li>)}
          </ul>
        </div> : <p className="empty">Add an expense in this period to see the category breakdown.</p>}
      </section>;

  return <main className="shell">
    <header className="mast">
      <div className="brand"><span className="brand-icon" aria-hidden="true">₱</span><span>Spending Ledger</span></div>
      <div className="mode">
        <span>{backend === null ? "Connecting" : backend ? "Local database" : personal ? "Personal · browser storage" : "Demo · sample data"}</span>
        {backend === false && <a href={personal ? "?" : "?mode=personal"}>{personal ? "Sample demo" : "Open personal ledger"}</a>}
        <ThemeSwitch />
        <button disabled={!ready} aria-pressed={masked} onClick={() => display.update({ private: !masked })}>
          {masked ? "Show amounts" : "Hide amounts"}
        </button>
      </div>
    </header>
    {display.failed && <p role="status">Display preferences could not be saved in this browser.</p>}
    <div className="page-head">
      <div><h1>{view === "Overview" ? "Spending overview" : view}</h1><p>{view === "Transactions"
        ? invalidDates ? "Invalid date range" : from && to ? `${from} – ${to}` : from ? `From ${from}` : to ? `Through ${to}` : "All transaction dates"
        : `${dates.format(range.start)} – ${dates.format(today)}, ${today.getFullYear()}`}</p></div>
      <div className="actions">
        <button disabled={!ready || busy} onClick={() => open("import")}>Import CSV</button>
        <button disabled={!ready || busy} onClick={() => open("quick")}>Quick Add</button>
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
    <div className="notice" role="status">{redact(notice)}</div>
    {lastDeleted && <div className="undo-row" role="status">
      <span>Deleted {lastDeleted.description} · {money(lastDeleted.amount)}</span>
      <button disabled={busy || !ready} onClick={() => undoDelete(lastDeleted)}>Undo</button>
      <button disabled={busy} onClick={() => setDeleted(stack => stack.slice(0, -1))}>Dismiss</button>
    </div>}
    {popup && <div role="alert" className="budget-popup">{redact(popup)}<button onClick={() => setPopup("")}>Dismiss</button></div>}
    {ready ? <>
      <nav className="view-switch" aria-label="Ledger sections">{["Overview", "Transactions", "Planning", "Reports"].map(name => <button key={name} aria-pressed={view === name} onClick={() => { setView(name); window.scrollTo(0,0); }}>{name}</button>)}
        <button className="primary mobile-add" aria-label="Quick Add" disabled={busy} onClick={() => open("quick")}>＋</button>
      </nav>
      {view === "Overview" && <Overview display={display} names={categoryNames} panels={{
        Totals: <section className="metrics" aria-label="Spending totals">
        <div><span>Net spending</span><strong>{money(spent)}</strong><small>Expenses minus refunds</small></div>
        <div><span>Income</span><strong>{money(income)}</strong><small>{wallet || "All accounts"}</small></div>
        <div><span>Cash flow</span><strong className={income >= spent ? "positive" : "worse"}>{money(income - spent)}</strong><small>Income minus net spending</small></div>
      </section>,
        Budget: <section className="finance-panel">
        <div className="section-head"><div><h2 className={remaining < 0 ? "worse" : ""}>{money(Math.abs(remaining))} {remaining < 0 ? "over budget" : "left"}</h2>
          <p>All accounts · {money(allSpent)} of {money(budget)} for the selected {period}</p></div>
          <button disabled={busy} onClick={() => open("budget")}>Edit budgets</button>
        </div>
        <progress className={remaining < 0 ? "over" : ""} aria-label="Overall budget used" aria-valuetext={`${money(allSpent)} of ${money(budget)}`} max={Math.max(1, budget)} value={Math.max(0, allSpent)} />
        <div className="comparison">
        <div><span>Change vs. last {period} </span><strong className={change > 0 ? "worse" : ""}>{change > 0 ? "+" : ""}{money(change)}</strong><small> Through the same day</small></div></div>
      </section>,
        Alerts: <section className="finance-panel">
        <div className="section-head"><div><h2>Budget alerts</h2><p>At 100% · Current periods · All accounts</p></div>
          {supported ? <button onClick={toggleAlerts}>{alertsOn ? "Disable" : "Enable"} browser alerts</button> : <small>In-app alerts only</small>}
        </div>
        {alerts.length === 0 && <p>All current budgets are below their limits.</p>}
        {alerts.length > 0 && <details><summary>View {alerts.length} active budget {alerts.length === 1 ? "alert" : "alerts"}</summary>
        {alerts.map(a => <div className="limit-row" key={a.period + a.name}>
          <b>{a.name} · This {a.period}</b><span>{money(a.used)} of {money(a.limit)}</span><strong>{redact(a.message)}</strong>
        </div>)}
        </details>}
      </section>,
        Categories: breakdown,
        "Recent activity": <section className="finance-panel">
          {activity.length === 0 && <p>No transactions in this period.</p>}
          {activity.map(row => <div className="display-row" key={row.id}>
            <span>{!row.income && display.badge(row.category)}{row.description}<small className="account-note">{row.date} · {row.account ?? "Unassigned"}</small></span>
            <strong>{row.income && "+"}{money(row.amount)}</strong>
          </div>)}
          <button onClick={() => { setView("Transactions"); window.scrollTo(0,0); }}>View transactions</button>
        </section>
      }} />}
      {view === "Reports" && <><div className="dashboard-grid">
        <section className="trend">
          <div className="section-head"><div><h2>Spending trend</h2><p>Running total through the period</p></div></div>
          <SpendingChart masked={masked} rows={current} prior={previous} period={period} today={today} />
          <div className="legend"><span>Current {period}</span><span>Previous {period}</span></div>
        </section>
        <section className="budgets">
          <div className="section-head"><h2>Category budgets</h2><button disabled={busy} onClick={() => open("category")}>Add category</button></div>
          {categories.map((category) => <button className="category" key={category.name}
            aria-pressed={filter === category.name && from === dateKey(range.start) && to === dateKey(today)}
            onClick={() => filterBudget(category.name)}>
            <span><b>{display.badge(category.name)}{category.name}</b><span>{money(category.spent)} <small>/ {money(category.target)}</small></span></span>
            <progress className={category.spent > category.target ? "over" : ""}
              max={Math.max(1, category.target)} value={Math.max(0, category.spent)}
              aria-label={category.name + " budget used"} aria-valuetext={`${money(category.spent)} of ${money(category.target)}`} />
          </button>)}
          {biggestIncrease && biggestIncrease.spent > biggestIncrease.prior &&
            <p className="insight"><b>{biggestIncrease.name}</b> had the largest increase, up {money(biggestIncrease.spent - biggestIncrease.prior)} from last {period}.</p>}
        </section>
      </div>
      {breakdown}
      </>}
      {view === "Planning" && <>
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
      <section className="finance-panel">
        <div className="section-head"><h2>Payday budget</h2><button disabled={busy} onClick={() => open("payday")}>{cycle ? "Edit plan" : "Set paydays"}</button></div>
        {cycle ? <>
          <p>{dates.format(cycle.start)} – {dates.format(cycle.end)} · All accounts</p>
          <strong>{redact(cycle.message)}</strong> · {money(cycle.used)} of {money(cycle.limit)}
          <progress className={cycle.used > cycle.limit ? "over" : ""} aria-label="Payday spending" aria-valuetext={`${money(cycle.used)} of ${money(cycle.limit)}`} max={cycle.limit} value={Math.max(0, cycle.used)} />
          <small>Resets each payday. No rollover.</small>
        </> : <p>Choose two days each month for a fresh spending limit.</p>}
      </section>
      <section className="finance-panel">
        <div className="section-head"><h2>Savings goals</h2>
          <button disabled={busy} onClick={() => { setGoalId(""); open("goal"); }}>Add goal</button></div>
        <p>Track savings manually without changing your spending or account totals.</p>
        {goals.map(g => <div key={g.id}>
          <div className="plan-row"><b>{g.name}</b><span>{money(g.saved)} of {money(g.target)} · {g.saved >= g.target ? "Goal reached" : money(g.target - g.saved) + " to go"}</span>
            <button disabled={busy} onClick={() => { setGoalId(g.id); open("goal"); }}>Update</button></div>
          <progress aria-label={g.name} aria-valuetext={`${money(g.saved)} of ${money(g.target)}`} max={g.target} value={g.saved} />
        </div>)}
      </section>
      <section className="finance-panel">
        <div className="section-head"><h2>Wallet activity</h2><button disabled={busy} onClick={() => open("transfer")}>Record transfer</button></div>
        <p>Net change for the selected {period}, including transfers. Opening balances excluded.</p>
        <div className="plan-row">{wallets.map(w => {
          const change = data.transactions.reduce((n,r) => r.account === w && inRange(r.date, range.start, today)
            ? n + (r.income ? r.amount : -r.amount) : n, 0);
          const moved = transfers.reduce((n,t) => !inRange(t.date, range.start, today) ? n :
            n + (t.to === w ? t.amount : t.from === w ? -t.amount : 0), 0);
          return <span key={w}>{w} <b>{money(change + moved)}</b></span>;
        })}</div>
        {!!transfers.length && <details><summary>All transfers ({transfers.length})</summary>
          {[...transfers].reverse().sort((a,b) => b.date.localeCompare(a.date)).map(t => <div key={t.id} className="plan-row">
            <span>{t.date} · {t.from} → {t.to}</span><b>{money(t.amount)}</b>
            <button disabled={busy} onClick={() => confirm("Remove this transfer?") && saveSettings({ ...settings, transfers: transfers.filter(r => r.id !== t.id) }, "Transfer removed.")}>Remove</button>
          </div>)}</details>}
      </section>
      </>}
      {view === "Transactions" && <section className="transactions">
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
            <td><span className="tag">{!item.income && display.badge(item.category)}{item.income ? "Income" : item.category}</span></td>
            <td className={"numeric " + (item.income || item.amount < 0 ? "refund" : "")}>{item.income ? "+" : ""}{money(item.amount)}</td>
            <td className="row-actions">
              <button className="quiet" aria-label={"Edit " + item.description} onClick={() => open("entry", item)}>Edit</button>
              <button className="quiet" aria-label={"Duplicate " + item.description} onClick={() => open("entry", null, template(item))}>Duplicate</button>
              <button disabled={busy} className="quiet" aria-label={"Favorite " + item.description}
                aria-pressed={isFavorite(item)}
                onClick={() => toggleFavorite(template(item))} title="Toggle favorite">{isFavorite(item) ? "★" : "☆"}</button>
            </td></tr>)}</tbody>
        </table></div> : !invalidDates && <p className="empty">{hasFilters ? "No transactions match these filters." : "Add a transaction or import a CSV to start tracking spending."}</p>}
        {pageCount > 1 && <nav className="transaction-pages" aria-label="Transaction pages">
          <span>{firstRow + 1}–{firstRow + visible.length} of {matching.length}</span>
          <div className="actions">
            <button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
            <button disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
          </div>
        </nav>}
      </section>}
    </> : !storageError && <div role="status" className="skeleton">Loading spending data…<div /><div /><div /></div>}
    {modal && <Modal title={modal === "category" ? "Add category" : modal === "goal" ? "Savings goal" : modal === "transfer" ? "Transfer funds" : modal === "payday" ? "Payday budget" : modal === "bill" ? "Add monthly bill" : modal === "quick" ? "Quick Add" : modal === "entry" ? copy ? "New from transaction" : editing ? "Edit transaction" : "Add transaction" : modal === "budget" ? "Edit " + period + "ly budgets" : "Import transactions"} close={close}>
      {error && <p className="error" role="alert">{error}</p>}
      {modal === "category" && <form onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const name = String(fields.get("name")).trim();
        if (!validCategory(name) || categoryNames.some(n => n.toLowerCase() === name.toLowerCase()))
          return setError("Choose a unique category starting with a letter or number. Avoid commas and special characters.");
        const category = { name, weekly_budget: Math.round(Number(fields.get("week")) * 100),
          monthly_budget: Math.round(Number(fields.get("month")) * 100), spent: 0, prior: 0 };
        void mutate(async () => {
          if (backend) await api("categories", "POST", category);
          else persist({ ...data, categories: [...data.categories, category] });
        }, name + " added.");
      }}>
        <label>Category name<input required name="name" maxLength={32} placeholder="Load" /></label>
        <label>Weekly limit (PHP)<input type="number" name="week" required min="0" max="1000000" step=".01" placeholder="250" /></label>
        <label>Monthly limit (PHP)<input type="number" name="month" required min="0" max="1000000" step=".01" placeholder="1000" /></label>
        <p>Zero means any spending triggers an alert. New limits increase the overall category total.</p>
        <button disabled={busy} className="primary">Save category</button>
      </form>}
      {modal === "payday" && <form onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const first = Number(fields.get("first")), second = Number(fields.get("second"));
        if (first >= second) return setError("Choose a second payday after the first.");
        saveSettings({ ...settings, payday: { first, second, amount: Math.round(Number(fields.get("amount")) * 100) } }, "Paydays saved.");
      }}>
        <label>First day of month to reset<input name="first" required type="number" min="1" max="30" defaultValue={settings.payday?.first ?? 15} /></label>
        <label>Second day<input name="second" required type="number" min="2" max="31" defaultValue={settings.payday?.second ?? 31} /></label>
        <label>Limit per payday (PHP)<input name="amount" type="number" required min=".01" max="1000000" step=".01" defaultValue={settings.payday ? settings.payday.amount / 100 : 5000} /></label>
        <p>Missing dates shift to month end. Overlapping dates reset once. Unused money and overspending do not carry forward.</p>
        <button disabled={busy} className="primary">Save plan</button>
        {cycle && <button disabled={busy} type="button" onClick={() => confirm("Remove payday plan?") && saveSettings({ ...settings, payday: undefined }, "Plan removed.")}>Remove plan</button>}
      </form>}
      {modal === "goal" && <form onSubmit={event => {
        event.preventDefault();
        const f = new FormData(event.currentTarget);
        const next = { id: goal?.id ?? crypto.randomUUID(), name: String(f.get("name")).trim(),
          target: Math.round(Number(f.get("target")) * 100), saved: Math.round(Number(f.get("saved")) * 100) };
        if (!next.name) return setError("Enter a goal name.");
        saveSettings({ ...settings, goals: [...goals.filter(g => g.id !== next.id), next] }, "Goal saved.");
      }}>
        <label>Goal name<input required name="name" maxLength={40} defaultValue={goal?.name} placeholder="Emergency fund" /></label>
        <label>Target (PHP)<input required type="number" min=".01" max="1000000" step=".01" name="target" defaultValue={goal && goal.target / 100} /></label>
        <label>Total saved (PHP)<input required type="number" min="0" max="1000000" step=".01" name="saved" defaultValue={(goal?.saved ?? 0) / 100} /></label>
        <button disabled={busy} className="primary">Save goal</button>
        {goal && <button disabled={busy} type="button" onClick={() => confirm("Remove this goal?") && saveSettings({ ...settings, goals: goals.filter(g => g.id !== goal.id) }, "Goal removed.")}>Remove goal</button>}
      </form>}
      {modal === "transfer" && <form onSubmit={event => {
        event.preventDefault();
        const f = new FormData(event.currentTarget);
        const from = String(f.get("from")), to = String(f.get("to"));
        if (from === to) return setError("Choose different wallets.");
        const t = { id: crypto.randomUUID(), from, to, date: String(f.get("date")), amount: Math.round(Number(f.get("amount")) * 100) };
        saveSettings({ ...settings, transfers: [...transfers, t] }, "Transfer recorded.");
      }}>
        <p>Record a transfer you already made. This does not move real money or count as spending.</p>
        <label>Date<input required name="date" type="date" min="1900-01-01" max={dateKey(actual)} defaultValue={dateKey(today)} /></label>
        <label>From<select name="from">{wallets.map(w => <option key={w}>{w}</option>)}</select></label>
        <label>To<select name="to" defaultValue="GCash">{wallets.map(w => <option key={w}>{w}</option>)}</select></label>
        <label>Amount (PHP)<input required type="number" name="amount" min=".01" step=".01" max="1000000" /></label>
        <button disabled={busy} className="primary">Record transfer</button>
      </form>}
      {modal === "bill" && <form onSubmit={addBill}>
        <label>Bill name<input name="description" required maxLength={120} /></label>
        <label>Amount (PHP)<input type="number" name="amount" required min=".01" max="1000000" step=".01" /></label>
        <label>Due day of each month<input type="number" name="day" min="1" max="31" required /></label>
        <label>Account<select name="account" defaultValue={wallet || "Bank"}>{accounts.map((name) => <option key={name}>{name}</option>)}</select></label>
        <p>Starts {month}. Mark paid to record an expense.</p>
        <button className="primary" disabled={busy}>Save bill</button>
      </form>}
      {modal === "quick" && <>
        {!favorites.length && <p className="account-note">Use ★ in Transactions to save favorites here.</p>}
        <p>Expense for today · {dateKey(actual)}</p>
        {favorites.length > 0 && <div className="favorites" aria-label="Favorites">
          <h3>Favorites</h3>
          {favorites.map((f, index) => <div key={index}>
            <button type="button" disabled={busy} onClick={() => open("entry", null, f)}>
              {f.description} · {money(f.amount)}
              <small className="account-note">{f.income ? "Income" : f.amount < 0 ? "Refund" : f.category} · {f.account}</small>
            </button>
            <button type="button" disabled={busy} aria-label={"Remove favorite " + f.description}
              onClick={() => toggleFavorite(f)}>Remove</button>
          </div>)}
        </div>}
      </>}
      {(modal === "entry" || modal === "quick") && <form key={modal} onSubmit={saveEntry}>
        <EntryFields initial={editing ? template(editing) : copy} quick={modal === "quick"}
          locked={Boolean(editing?.occurrence)} date={editing?.date ?? dateKey(copy ? actual : today)}
          account={wallet || "Bank"} names={categoryNames} recent={recent} />

        <div className="form-actions">
          {editing && <button type="button" className="danger" disabled={busy} onClick={() => {
            if (!confirm("Delete this transaction?")) return;
            void mutate(() => removeEntry(editing), "Transaction deleted.");
          }}>Delete</button>}
          <button className="primary" disabled={busy}>{modal === "quick" ? "Save expense" : "Save transaction"}</button>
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
            setPreview(previewCsv(await file.text(), data.transactions, categoryNames));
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

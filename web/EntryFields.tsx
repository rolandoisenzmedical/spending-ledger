import { useState } from "react";
import { accounts, money } from "./model";
import { calculate } from "./shortcuts";
import type { Favorite } from "./shortcuts";

type Props = {
  initial?: Favorite;
  quick: boolean;
  locked: boolean;
  date: string;
  account: string;
  names: string[];
  recent: string[];
};

export function EntryFields({ initial, quick, locked, date, account, names, recent }: Props) {
  const [category, setCategory] = useState(initial?.category ?? (quick ? recent[0] : undefined) ?? names[0]);
  const [income, setIncome] = useState(Boolean(initial?.income));
  const [amount, setAmount] = useState(initial ? String(Math.abs(initial.amount) / 100) : "");
  const total = calculate(amount);
  const description = <label>Description{quick && " (optional)"}
    <input name="description" required={!quick} maxLength={120}
      placeholder={quick ? category : "What was it for?"} defaultValue={initial?.description} />
  </label>;

  return <>
    {!quick && description}
    <div className="form-grid entry-fields">
      {!quick && <label>Date<input name="date" type="date" required min="1900-01-01" max="9999-12-31" defaultValue={date} /></label>}
      <label className="entry-amount">Amount (PHP)
        <input name="amount" required maxLength={120} data-quick-amount={quick || undefined} inputMode="decimal"
          placeholder="150 + 80 + 45" value={amount} onChange={event => setAmount(event.target.value)} />
        <output aria-live="polite">{amount && (Number.isFinite(total) ? money(total) : "Enter a positive total up to ₱1,000,000")}</output>
      </label>
      <div className="operators" role="group" aria-label="Calculator">
        {["+", "-", "×", "÷"].map(op => <button key={op} type="button" onClick={event => {
          setAmount(value => value ? value.trimEnd().replace(/[+×÷-]$/, "") + op : "");
          const input = event.currentTarget.form?.elements.namedItem("amount");
          if (input instanceof HTMLInputElement) input.focus();
        }}>{op}</button>)}
      </div>
      <label>Account<select name="account" defaultValue={initial?.account ?? account}>
        {accounts.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <label>Category<select disabled={income || locked} name="category" value={category}
        onChange={event => setCategory(event.target.value)}>
        {names.map(name => <option key={name}>{name}</option>)}
      </select></label>
      {!income && !locked && recent.length > 0 && <div className="recent" role="group" aria-label="Recent categories">
        <small>Recent</small>
        {recent.map(name => <button type="button" key={name} aria-pressed={name === category}
          onClick={() => setCategory(name)}>{name}</button>)}
      </div>}
      {!quick && <label>Type<select name="type" disabled={locked}
        onChange={event => setIncome(event.target.value === "income")}
        defaultValue={initial?.income ? "income" : initial && initial.amount < 0 ? "refund" : "expense"}>
        <option value="expense">Expense</option><option value="refund">Refund</option><option value="income">Income</option>
      </select></label>}
    </div>
    {quick && description}
  </>;
}

import { useState, type ReactNode } from "react";

const titles = ["Totals", "Budget", "Alerts", "Categories", "Recent activity"] as const;
type Widget = typeof titles[number];
type Settings = {
  order: Widget[];
  hidden: Widget[];
  collapsed: Widget[];
  private: boolean;
  styles: Record<string, { icon: string; color: number }>;
};
const defaults: Settings = { order: [...titles], hidden: [], collapsed: [], private: false, styles: {} };
const colors = ["Blue","Teal","Orange","Purple","Rose","Cyan","Red","Olive","Indigo","Pink","Brown","Green"];
const icons = ["🍴","🚕","🧾","🛍️","📱","🏠","🩺","🎓","🎮","☕","✈️","🐾","🏷️"];

function read(key: string): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved && Array.isArray(saved.order) && titles.every(t => saved.order.includes(t))
      && saved.order.length === titles.length && Array.isArray(saved.hidden)
      && Array.isArray(saved.collapsed) && saved.styles) return saved;
  } catch { /* Storage may be disabled. */ }
  return defaults;
}

export function useDashboard(mode: string, names: string[]) {
  const key = "ledger-display-v1-" + mode;
  const [session, setSession] = useState(() => ({ key, settings: read(key), failed: false }));
  const settings = session.key === key ? session.settings : read(key);
  function update(change: Partial<Settings>) {
    const next = { ...settings, ...change };
    let failed = false;
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { failed = true; }
    setSession({ key, settings: next, failed });
  }
  function appearance(name: string) {
    const custom = Object.hasOwn(settings.styles, name) ? settings.styles[name] : undefined;
    const icon = new Map([["Food","🍴"],["Transport","🚕"],["Bills","🧾"],["Shopping","🛍️"],["Load","📱"]]).get(name);
    return {
      icon: icons.includes(custom?.icon ?? "") ? custom!.icon : icon || "🏷️",
      color: custom && colors[custom.color] ? custom.color : Math.max(0,names.indexOf(name)) % colors.length
    };
  }
  const color = (name: string) => "spending-color-" + appearance(name).color;
  const badge = (name: string) => <span aria-hidden="true" className={"category-icon " + color(name)}>{appearance(name).icon}</span>;
  return { settings, update, appearance, color, badge, failed: session.key === key && session.failed };
}

export function Dashboard({ display, names, panels }: {
  display: ReturnType<typeof useDashboard>;
  names: string[];
  panels: Record<Widget, ReactNode>;
}) {
  const { settings, update, appearance, badge } = display;
  const { order, hidden, collapsed } = settings;
  function move(i: number, offset: number) {
    const next = [...order];
    next.splice(i + offset, 0, ...next.splice(i, 1));
    update({ order: next });
  }
  const toggle = (list: Widget[], t: Widget) => list.includes(t) ? list.filter(x => x !== t) : [...list,t];
  return <>
    <details className="customize">
      <summary>Customize dashboard</summary>
      <p>Choose what appears and in which order.</p>
      {order.map((t,i) => <div key={t} className="display-row">
        <label><input type="checkbox" checked={!hidden.includes(t)}
          onChange={() => update({ hidden: toggle(hidden,t) })} /> {t}</label>
        <button disabled={!i} aria-label={"Move " + t + " up"} onClick={() => move(i,-1)}>↑</button>
        <button disabled={i === order.length-1} aria-label={"Move " + t + " down"} onClick={() => move(i,1)}>↓</button>
      </div>)}
      <details>
        <summary>Category icons and colors</summary>
        {names.map(name => {
          const style = appearance(name);
          const save = (change: Partial<typeof style>) => update({ styles: { ...settings.styles, [name]: { ...style, ...change } } });
          return <div className="display-row" key={name}>
            <span>{badge(name)}{name}</span>
            <select aria-label={name + " icon"} value={style.icon} onChange={e => save({ icon: e.target.value })}>
              {icons.map(icon => <option key={icon}>{icon}</option>)}
            </select>
            <select aria-label={name + " color"} value={style.color} onChange={e => save({ color: Number(e.target.value) })}>
              {colors.map((c,i) => <option key={c} value={i}>{c}</option>)}
            </select>
          </div>;
        })}
      </details>
      <button onClick={() => update({ ...defaults, private: settings.private })}>Reset layout and categories</button>
    </details>
    {hidden.length === order.length && <p>All sections hidden. Open Customize dashboard to show them again.</p>}
    {order.filter(t => !hidden.includes(t)).map(t => <div className="widget" key={t}>
      <button className="fold" aria-expanded={!collapsed.includes(t)}
        onClick={() => update({ collapsed: toggle(collapsed,t) })}>{t} {collapsed.includes(t) ? "＋" : "−"}</button>
      {!collapsed.includes(t) && panels[t]}
    </div>)}
  </>;
}

import { addDays, bounds, dateKey, money } from "./model";
import type { Period, Transaction } from "./model";

export function SpendingChart({ masked, rows, prior, period, today }: { masked: boolean; rows: Transaction[]; prior: Transaction[]; period: Period; today: Date }) {
  const range = bounds(period, today);
  const days = period === "week" ? 7 : new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const labels = period === "week" ? [0, 1, 2, 3, 4, 5, 6] : [0, 6, 13, 20, days - 1];
  const series = (items: Transaction[], start: Date, end: Date) => {
    let running = 0;
    return Array.from({ length: days }, (_, i) => {
      const day = addDays(start, i);
      if (dateKey(day) > dateKey(end)) return null;
      running += items.filter((item) => item.date === dateKey(day)).reduce((sum, item) => sum + item.amount, 0);
      return running;
    });
  };
  const current = series(rows, range.start, today);
  const previous = series(prior, range.previous, range.previousEnd);
  const low = Math.min(0, ...current.map(Number), ...previous.map(Number));
  const high = Math.max(low + 100, ...current.map(Number), ...previous.map(Number));
  const x = (i: number) => 85 + i * 575 / (days - 1);
  const y = (value: number) => 165 - (value - low) * 145 / (high - low);
  const points = (values: (number | null)[]) => values.flatMap((value, i) => value === null ? [] : [[x(i), y(value)]]);
  return <svg className="chart" viewBox="0 0 680 201" role="img" aria-label="Cumulative net spending for the current and previous period through the same elapsed day">
    {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
      const value = low + (high - low) * ratio;
      return <g key={ratio}><line x1="85" x2="660" y1={y(value)} y2={y(value)} className="gridline" />
        <text x="75" y={y(value) + 4} textAnchor="end">{masked ? "••••" : money(value).split(".")[0]}</text></g>;
    })}
    {labels.map((i) => <text key={i} x={x(i)} y="194" textAnchor="middle">
      {period === "week" ? addDays(range.start, i).toLocaleDateString("en-PH", { weekday: "short" }) : i + 1}
    </text>)}
    <polyline points={points(previous).join(" ")} className="prior-line" />
    <polyline points={points(current).join(" ")} className="current-line" />
    {[points(previous).at(-1), points(current).at(-1)].map((point, i) => point &&
      <circle key={i} cx={point[0]} cy={point[1]} r="4" className={i ? "current-dot" : "prior-dot"} />
    )}
  </svg>;
}

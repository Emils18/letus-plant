import { useMemo, useState } from "react";
import { scanClass } from "@/lib/scan-guidance";

type ScanFilterRecord = {
  captured_at?: string | null;
  created_at?: string | null;
  disease_name?: string | null;
  result?: string | null;
};

const initialFilter = { period: "all", day: "", month: "", week: "", disease: "", from: "", to: "" };
const manila = (timestamp: number) => new Date(timestamp + 8 * 60 * 60 * 1000).toISOString();
const inputStyle = "block min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-slate-900";

function isoWeekRange(value: string) {
  const match = /^(\d{4})-W(\d{2})$/.exec(value);
  if (!match) return null;

  const jan4 = new Date(Date.UTC(Number(match[1]), 0, 4));
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + (Number(match[2]) - 1) * 7);
  const nextMonday = new Date(monday);
  nextMonday.setUTCDate(monday.getUTCDate() + 7);
  return [monday.toISOString().slice(0, 10), nextMonday.toISOString().slice(0, 10)] as const;
}

export function useScanFilters<T extends ScanFilterRecord>(source: T[]) {
  const [filter, setFilter] = useState(initialFilter);
  const change = (key: keyof typeof initialFilter, value: string) =>
    setFilter((current) => ({ ...current, [key]: value }));

  const today = manila(Date.now()).slice(0, 10);
  const datePrefix = filter.period === "today" ? today
    : filter.period === "day" ? filter.day
    : filter.period === "month" ? filter.month
    : "";
  const weekRange = filter.period === "week" ? isoWeekRange(filter.week) : null;
  const dateRequired = (filter.period === "day" && !filter.day)
    || (filter.period === "month" && !filter.month)
    || (filter.period === "week" && !weekRange);

  const records = useMemo(() => dateRequired ? [] : source.filter((row) => {
    if (filter.disease && scanClass(row.disease_name || row.result) !== filter.disease) return false;
    if (!datePrefix && !weekRange && !filter.from && !filter.to) return true;

    const timestamp = Date.parse(row.captured_at || row.created_at || "");
    if (!Number.isFinite(timestamp)) return false;
    const local = manila(timestamp);
    const date = local.slice(0, 10);
    const time = local.slice(11, 16);
    const withinDate = weekRange
      ? date >= weekRange[0] && date < weekRange[1]
      : date.startsWith(datePrefix);
    const withinTime = filter.from > filter.to && filter.to
      ? time >= filter.from || time <= filter.to
      : time >= filter.from && (!filter.to || time <= filter.to);
    return withinDate && withinTime;
  }), [source, dateRequired, datePrefix, weekRange, filter.disease, filter.from, filter.to]);

  const controls = (
    <details className="my-4 rounded-xl border border-slate-300 bg-white p-4 text-slate-900">
      <summary className="cursor-pointer font-bold">Filter scan reports ({records.length})</summary>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label>Scan period<select className={inputStyle} value={filter.period} onChange={(event) => change("period", event.target.value)}>
          <option value="all">All dates</option>
          <option value="today">Today</option>
          <option value="day">Choose day</option>
          <option value="week">Choose week</option>
          <option value="month">Choose month</option>
        </select></label>
        {filter.period === "day" && <label>Day<input className={inputStyle} type="date" value={filter.day} onChange={(event) => change("day", event.target.value)} /></label>}
        {filter.period === "week" && <label>Week<input className={inputStyle} type="week" value={filter.week} onChange={(event) => change("week", event.target.value)} /></label>}
        {filter.period === "month" && <label>Month<input className={inputStyle} type="month" value={filter.month} onChange={(event) => change("month", event.target.value)} /></label>}
        <label>From time<input className={inputStyle} type="time" value={filter.from} onChange={(event) => change("from", event.target.value)} /></label>
        <label>Through time<input className={inputStyle} type="time" value={filter.to} onChange={(event) => change("to", event.target.value)} /></label>
        <label>Disease/result<select className={inputStyle} value={filter.disease} onChange={(event) => change("disease", event.target.value)}>
          <option value="">All results</option>
          {["Healthy", "Downy Mildew", "Powdery Mildew", "Septoria Blight"].map((name) =>
            <option key={name} value={scanClass(name)}>{name}</option>)}
        </select></label>
        <button type="button" onClick={() => setFilter(initialFilter)} className="min-h-11 px-3 underline">Clear filters</button>
      </div>
    </details>
  );

  return { records, controls };
}

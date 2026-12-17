import type { ColumnFormat } from "./contentTypes";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const full = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeStyle: "short" });
const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

export function relativeDate(iso: string | null | undefined): string {
  if (!iso) return "-";
  const secs = (new Date(iso).getTime() - Date.now()) / 1000;
  for (const [unit, size] of UNITS) {
    if (Math.abs(secs) >= size) return rtf.format(Math.round(secs / size), unit);
  }
  return "just now";
}

export function fullDate(iso: string | null | undefined): string {
  return iso ? full.format(new Date(iso)) : "";
}

const short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** "20 Feb 2026" (the worklist and side-by-side screens). */
export function shortDate(iso: string | null | undefined): string {
  return iso ? short.format(new Date(iso)) : "-";
}

export function formatValue(value: unknown, format: ColumnFormat = "text"): string {
  if (value === null || value === undefined || value === "") return "-";
  switch (format) {
    case "money":
      return money.format(Number(value));
    case "bool":
      return value === true || value === 1 || value === "1" ? "Yes" : "No";
    case "relative":
      return relativeDate(String(value));
    default:
      return String(value);
  }
}

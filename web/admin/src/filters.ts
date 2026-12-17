/**
 * The list's Filters: which fields a type offers, the operators per kind of field (only those
 * the API's `where` supports: eq ne gt gte lt lte like), and the URL form of applied filters.
 * The server applies them; the page only builds the `where`.
 */
import type { ContentType } from "./contentTypes";

export type FieldKind = "text" | "number" | "bool" | "date" | "status";
export type FilterField = { name: string; label: string; kind: FieldKind };
export type Op = "eq" | "ne" | "gt" | "gte" | "lt" | "lte" | "like";
export type Filter = { field: string; op: Op; value: string };

export const OPERATORS: Record<FieldKind, { op: Op; label: string }[]> = {
  text: [
    { op: "like", label: "contains" },
    { op: "eq", label: "is" },
    { op: "ne", label: "is not" },
  ],
  number: [
    { op: "eq", label: "is" },
    { op: "ne", label: "is not" },
    { op: "gt", label: "is greater than" },
    { op: "gte", label: "is greater than or equal to" },
    { op: "lt", label: "is less than" },
    { op: "lte", label: "is less than or equal to" },
  ],
  bool: [{ op: "eq", label: "is" }],
  date: [
    { op: "gte", label: "is on or after" },
    { op: "lt", label: "is before" },
  ],
  status: [
    { op: "eq", label: "is" },
    { op: "ne", label: "is not" },
  ],
};

export const STATUS_VALUES = [
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
  { value: "modified", label: "Modified" },
];

/** Every scalar field of the type, plus Created / Updated and Status (no id, no document id). */
export function filterFields(t: ContentType): FilterField[] {
  const out: FilterField[] = t.fields.map((f) => ({
    name: f.name,
    label: f.label,
    kind: f.format === "money" ? "number" : f.format === "bool" ? "bool" : "text",
  }));
  out.push({ name: "created_at", label: "Created", kind: "date" });
  out.push({ name: "updated_at", label: "Updated", kind: "date" });
  if (t.draftAndPublish) out.push({ name: "status", label: "Status", kind: "status" });
  return out;
}

export function parseFilters(raw: string | null, fields: FilterField[]): Filter[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list.flatMap((f) => {
      if (!Array.isArray(f) || f.length !== 3) return [];
      const [field, op, value] = f as [string, Op, string];
      const def = fields.find((x) => x.name === field);
      if (!def || !OPERATORS[def.kind].some((o) => o.op === op)) return [];
      return [{ field, op, value: String(value) }];
    });
  } catch {
    return [];
  }
}

export const serializeFilters = (filters: Filter[]) =>
  filters.length ? JSON.stringify(filters.map((f) => [f.field, f.op, f.value])) : null;

/** The value as the server compares it. Dates: the start of the picked day, UTC. */
export function wireValue(kind: FieldKind, value: string): unknown {
  if (kind === "number") return Number(value);
  if (kind === "bool") return value === "true";
  if (kind === "date") return `${value}T00:00:00Z`;
  return value;
}

/**
 * Adds the filters to a `where` map. Two filters on one column (a date range) become one
 * condition with both operators.
 */
export function applyFilters(where: Record<string, unknown>, filters: Filter[], fields: FilterField[]) {
  for (const f of filters) {
    const def = fields.find((x) => x.name === f.field);
    if (!def) continue;
    const v = wireValue(def.kind, f.value);
    const prev = where[f.field];
    const cond = f.op === "eq" ? { eq: v } : { [f.op]: v };
    where[f.field] = prev && typeof prev === "object" && !Array.isArray(prev) ? { ...(prev as object), ...cond } : cond;
  }
  return where;
}

/**
 * The list's query from its URL parameters (locale, sort, q, filters): the `where` and sort the
 * server applies. The list and the edit view's next/previous read the same collection.
 * `defaultLocale`: the configured default (useLocales), for a URL without `locale`.
 */
export function listQuery(t: ContentType, params: URLSearchParams, defaultLocale = "en") {
  const locale = params.get("locale") ?? defaultLocale;
  const [sortCol, sortDirRaw] = (params.get("sort") ?? `${t.defaultSort.column}:${t.defaultSort.direction}`).split(":");
  const sortDir: "asc" | "desc" = sortDirRaw === "desc" ? "desc" : "asc";
  const q = params.get("q") ?? "";
  const fields = filterFields(t);
  const filters = parseFilters(params.get("filters"), fields);
  const where: Record<string, unknown> = { is_list_row: true };
  if (t.localized) where.locale = locale;
  if (q) where.search_text = { like: q };
  applyFilters(where, filters, fields);
  return { locale, sortCol, sortDir, q, fields, filters, where };
}

export function chipText(f: Filter, fields: FilterField[]): string {
  const def = fields.find((x) => x.name === f.field);
  if (!def) return "";
  const op = OPERATORS[def.kind].find((o) => o.op === f.op)?.label ?? f.op;
  const value =
    def.kind === "bool" ? (f.value === "true" ? "true" : "false")
    : def.kind === "status" ? (STATUS_VALUES.find((s) => s.value === f.value)?.label ?? f.value)
    : def.kind === "number" && /price/.test(def.name) ? `$${Number(f.value).toLocaleString("en-US")}`
    : f.value;
  return `${def.label} ${op} ${value}`;
}

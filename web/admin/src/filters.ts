/**
 * The list's Filters: which fields a type offers, the operators per kind of field (only those
 * the API's `where` supports: eq ne gt gte lt lte like), and the URL form of applied filters.
 * The server applies them; the page only builds the `where`.
 */
import type { ContentType } from "./contentTypes";

// Chunk 12: "stage" (a review stage, by id; the workflow's stages as options) and "person" (the
// assignee: a person picked with the assignee picker, stored as `id|Name`, or empty).
export type FieldKind = "text" | "number" | "bool" | "date" | "status" | "stage" | "person";
export type FilterField = { name: string; label: string; kind: FieldKind; options?: { value: string; label: string; color?: string }[] };
export type Op = "eq" | "ne" | "gt" | "gte" | "lt" | "lte" | "like" | "empty" | "not_empty";
export type Filter = { field: string; op: Op; value: string };

/** Operators that take no value. */
export const NO_VALUE: Op[] = ["empty", "not_empty"];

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
  stage: [
    { op: "eq", label: "is" },
    { op: "ne", label: "is not" },
  ],
  person: [
    { op: "eq", label: "is" },
    { op: "ne", label: "is not" },
    { op: "empty", label: "is empty" },
    { op: "not_empty", label: "is not empty" },
  ],
};

/** A review stage as the list's filter offers it (chunk 12). */
export type ReviewFilterInfo = { stages: { id: string; name: string; color: string }[] };

export const STATUS_VALUES = [
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
  { value: "modified", label: "Modified" },
];

/** Every scalar field of the type, plus Created / Updated and Status (no id, no document id);
 *  with a review workflow (chunk 12) also Review stage and Assignee. */
export function filterFields(t: ContentType, review?: ReviewFilterInfo | null): FilterField[] {
  const out: FilterField[] = t.fields.map((f) => ({
    name: f.name,
    label: f.label,
    kind: f.format === "money" ? "number" : f.format === "bool" ? "bool" : "text",
  }));
  out.push({ name: "created_at", label: "Created", kind: "date" });
  out.push({ name: "updated_at", label: "Updated", kind: "date" });
  if (t.draftAndPublish) out.push({ name: "status", label: "Status", kind: "status" });
  if (review) {
    out.push({ name: "review_stage_id", label: "Review stage", kind: "stage",
      options: review.stages.map((s) => ({ value: s.id, label: s.name, color: s.color })) });
    out.push({ name: "assignee_id", label: "Assignee", kind: "person" });
  }
  return out;
}

/** A person filter's value: `id|Name` (the name only for the chip). */
export const personValue = (id: string, name: string) => `${id}|${name}`;
const personId = (v: string) => v.split("|")[0] ?? "";
const personName = (v: string) => v.split("|").slice(1).join("|") || personId(v);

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
  if (kind === "stage") return Number(value);
  if (kind === "person") return personId(value);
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
    // "is empty": the list's assignee column reads '' for nobody (a `where` can't match NULL).
    const cond = f.op === "empty" ? { eq: "" } : f.op === "not_empty" ? { ne: "" } : f.op === "eq" ? { eq: v } : { [f.op]: v };
    where[f.field] = prev && typeof prev === "object" && !Array.isArray(prev) ? { ...(prev as object), ...cond } : cond;
  }
  return where;
}

/**
 * The list's query from its URL parameters (locale, sort, q, filters): the `where` and sort the
 * server applies. The list and the edit view's next/previous read the same collection.
 * `defaultLocale`: the configured default (useLocales), for a URL without `locale`.
 */
export function listQuery(t: ContentType, params: URLSearchParams, defaultLocale = "en",
  opts: { review?: ReviewFilterInfo | null; me?: string | null } = {}) {
  const locale = params.get("locale") ?? defaultLocale;
  const [sortCol, sortDirRaw] = (params.get("sort") ?? `${t.defaultSort.column}:${t.defaultSort.direction}`).split(":");
  const sortDir: "asc" | "desc" = sortDirRaw === "desc" ? "desc" : "asc";
  const q = params.get("q") ?? "";
  const fields = filterFields(t, opts.review);
  const filters = parseFilters(params.get("filters"), fields);
  // Chunk 12: the "Assigned to me" chip (`?assigned=me`), on types with a review workflow.
  const assignedToMe = Boolean(opts.review) && params.get("assigned") === "me";
  const where: Record<string, unknown> = { is_list_row: true };
  if (t.localized) where.locale = locale;
  if (q) where.search_text = { like: q };
  applyFilters(where, filters, fields);
  if (assignedToMe) where.assignee_id = opts.me ?? "-";
  return { locale, sortCol, sortDir, q, fields, filters, where, assignedToMe };
}

export function chipText(f: Filter, fields: FilterField[]): string {
  const def = fields.find((x) => x.name === f.field);
  if (!def) return "";
  const op = OPERATORS[def.kind].find((o) => o.op === f.op)?.label ?? f.op;
  if (NO_VALUE.includes(f.op)) return `${def.label} ${op}`;
  const value =
    def.kind === "bool" ? (f.value === "true" ? "true" : "false")
    : def.kind === "status" ? (STATUS_VALUES.find((s) => s.value === f.value)?.label ?? f.value)
    : def.kind === "stage" ? (def.options?.find((s) => s.value === f.value)?.label ?? "a removed stage")
    : def.kind === "person" ? personName(f.value)
    : def.kind === "number" && /price/.test(def.name) ? `$${Number(f.value).toLocaleString("en-US")}`
    : f.value;
  return `${def.label} ${op} ${value}`;
}

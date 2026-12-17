import { fieldErrorsOf, refusalText } from "./form";
import type { FieldRule } from "./fields";

/*
 * The edit form's components (agents/chunks/04-components/notes/web-form.md, "Form state"):
 * beside the entry's own draft, a tree of component rows per component field. Nothing is
 * written until Save; Save then sends one record write per changed row, in four steps
 * (the entry, inserts parents first, patches, deletes children first). The tables' hooks
 * judge each write; a refused row stays dirty with its message, the rest stay saved.
 *
 * Keys: an existing row is keyed by its id, a new one by `new:<n>`. A list is keyed by its
 * parent's key ("root" for the entry) and the field name: `listKey(parent, field)`.
 */

/** A component field as describe_fields sends it. */
export type ComponentRule = FieldRule & {
  kind: "component";
  component: string;
  single: boolean;
  entity: string;
  column: string;
  main_field: string | null;
};
export const isComponentRule = (r: FieldRule): r is ComponentRule => r.kind === "component";

/** What the draft needs of a row model: its id, its values, and the client's writes. */
export type RowModel = {
  id: string;
  [field: string]: unknown;
};
type Result = { ok: true; value?: unknown } | { ok: false; error: { message: string; fieldErrors?: Record<string, string> } };

/** The writes Save makes, so the gallery and the tests can stand in for the API. */
export type Writer = {
  create(entity: string, values: Record<string, unknown>): Promise<Result>;
  patch(model: RowModel, fields: Record<string, unknown>): Promise<Result>;
  remove(model: RowModel): Promise<Result>;
  /** The rows of a child list, read fresh (for deleting a removed row's subtree). */
  children(entity: string, column: string, parentId: string): Promise<RowModel[]>;
};

export type NewRow = {
  key: string;
  table: string;
  entity: string;
  column: string;
  field: string;
  parentKey: string;
  values: Record<string, unknown>;
  /** Set once Save created it, until the row arrives from the server. */
  savedId?: string;
};

type LiveList = { table: string; entity: string; rows: RowModel[] };

export const ROOT = "root";
export const listKey = (parentKey: string, field: string) => `${parentKey}::${field}`;
const isNewKey = (k: string) => k.startsWith("new:");
const sameValue = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);
const empty = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

export type SaveOutcome = { ok: boolean; wrote: number; failed: number; message: string | null; fieldErrors: boolean };

export class ComponentDraft {
  private version = 0;
  private listeners = new Set<() => void>();
  private seq = 0;
  /** Rows the server has, per list, in position order. */
  private live = new Map<string, LiveList>();
  private added = new Map<string, NewRow>();
  private edits = new Map<string, Record<string, unknown>>();
  private removed = new Map<string, { table: string; entity: string; lk: string }>();
  /** The order on screen, for lists the user reordered or added to. */
  private order = new Map<string, string[]>();
  /** Lists whose numbering Save rewrites (reordered, added to or removed from). */
  private touched = new Set<string>();
  /** Errors per row key and field; "" is the whole component. */
  private errors = new Map<string, Record<string, string>>();
  private listErrors = new Map<string, string>();
  /** The open item per repeatable list (one at a time). */
  private openItem = new Map<string, string | null>();

  /** Rules per component table, for the checks and messages. */
  constructor(private rulesOf: (table: string) => FieldRule[] | null | undefined) {}

  /* ---------------------------------------------------------------- subscription */

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  getVersion = () => this.version;
  private bump() {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  /* ---------------------------------------------------------------- reading */

  /** A list's rows from the server. Rows Save created are adopted once they arrive. */
  setLive(lk: string, table: string, entity: string, rows: RowModel[]) {
    const prev = this.live.get(lk);
    const sig = (rs: RowModel[]) => rs.map((r) => `${r.id}@${String(r.position)}`).join(",");
    let changed = !prev || sig(prev.rows) !== sig(rows);
    this.live.set(lk, { table, entity, rows });
    for (const n of [...this.added.values()]) {
      if (n.savedId && rows.some((r) => r.id === n.savedId)) {
        this.adopt(n);
        changed = true;
      }
    }
    // Once the server's order is the one on screen, the screen follows the server again.
    const o = this.order.get(lk);
    if (o && !this.touched.has(lk)) {
      const liveKeys = rows.map((r) => r.id);
      if (o.filter((k) => liveKeys.includes(k)).join() === liveKeys.join()) {
        this.order.delete(lk);
        changed = true;
      }
    }
    if (changed) this.bump();
  }

  private adopt(n: NewRow) {
    const id = n.savedId!;
    this.added.delete(n.key);
    for (const [k, keys] of this.order) this.order.set(k, keys.map((x) => (x === n.key ? id : x)));
    for (const c of this.added.values()) if (c.parentKey === n.key) c.parentKey = id;
    const err = this.errors.get(n.key);
    if (err) { this.errors.delete(n.key); this.errors.set(id, err); }
    for (const [k, v] of this.openItem) if (v === n.key) this.openItem.set(k, id);
  }

  private model(key: string): { row: RowModel; table: string; entity: string; lk: string } | null {
    for (const [lk, l] of this.live) {
      const row = l.rows.find((r) => r.id === key);
      if (row) return { row, table: l.table, entity: l.entity, lk };
    }
    return null;
  }

  /** The keys a list shows, in screen order. */
  keys(lk: string): string[] {
    const liveKeys = (this.live.get(lk)?.rows ?? []).map((r) => r.id);
    const addedKeys = [...this.added.values()].filter((n) => listKey(n.parentKey, n.field) === lk).map((n) => n.key);
    const known = new Set([...liveKeys, ...addedKeys]);
    const o = this.order.get(lk);
    const keys = o
      ? [...o.filter((k) => known.has(k)), ...liveKeys.filter((k) => !o.includes(k)), ...addedKeys.filter((k) => !o.includes(k))]
      : [...liveKeys, ...addedKeys];
    return keys.filter((k) => !this.removed.has(k));
  }

  isNew(key: string) { return this.added.has(key); }
  /** A new row Save hasn't written yet. */
  isUnsaved(key: string) { const n = this.added.get(key); return Boolean(n && !n.savedId); }
  /** Whether a list has loaded from the server (or was given rows). */
  isLoaded(lk: string) { return this.live.has(lk); }

  value(key: string, field: string): unknown {
    const n = this.added.get(key);
    if (n) return n.values[field] ?? null;
    const e = this.edits.get(key);
    if (e && field in e) return e[field];
    return this.model(key)?.row[field] ?? null;
  }

  errorsOf(key: string): Record<string, string> { return this.errors.get(key) ?? {}; }
  listError(lk: string) { return this.listErrors.get(lk) ?? null; }
  hasError(key: string) { return Object.keys(this.errors.get(key) ?? {}).length > 0; }
  open(lk: string) { return this.openItem.get(lk) ?? null; }

  get isDirty(): boolean {
    if (this.added.size > 0 && [...this.added.values()].some((n) => !n.savedId)) return true;
    if (this.edits.size > 0 || this.removed.size > 0) return true;
    for (const lk of this.touched) if (this.positionChanges(lk).length > 0) return true;
    return false;
  }

  /** Existing rows of a touched list whose number changes: [key, new position]. */
  private positionChanges(lk: string): [string, number][] {
    const out: [string, number][] = [];
    this.keys(lk).forEach((k, i) => {
      if (this.added.has(k)) return;
      const m = this.model(k);
      if (m && m.row.position !== i + 1) out.push([k, i + 1]);
    });
    return out;
  }

  /* ---------------------------------------------------------------- editing */

  setOpen(lk: string, key: string | null) {
    this.openItem.set(lk, key);
    this.bump();
  }

  set(key: string, field: string, v: unknown) {
    const n = this.added.get(key);
    if (n) n.values = { ...n.values, [field]: v };
    else {
      const m = this.model(key);
      const e = { ...(this.edits.get(key) ?? {}) };
      if (m && sameValue(m.row[field], v)) delete e[field];
      else e[field] = v;
      if (Object.keys(e).length) this.edits.set(key, e);
      else this.edits.delete(key);
    }
    const errs = this.errors.get(key);
    if (errs && (errs[field] || errs[""])) {
      const { [field]: _a, "": _b, ...rest } = errs;
      if (Object.keys(rest).length) this.errors.set(key, rest);
      else this.errors.delete(key);
    }
    this.bump();
  }

  /** A new row at the end of a list (a single component's only row), with its defaults. */
  add(parentKey: string, rule: ComponentRule): string {
    const key = `new:${++this.seq}`;
    const values: Record<string, unknown> = {};
    for (const r of this.rulesOf(rule.component) ?? []) {
      if (r.kind !== "component" && r.default !== null && r.default !== undefined) values[r.name] = r.default;
    }
    const lk = listKey(parentKey, rule.name);
    const before = this.keys(lk);
    this.added.set(key, { key, table: rule.component, entity: rule.entity, column: rule.column, field: rule.name, parentKey, values });
    this.order.set(lk, [...before, key]);
    this.touched.add(lk);
    this.listErrors.delete(lk);
    if (!rule.single) this.openItem.set(lk, key);
    this.bump();
    return key;
  }

  /** Removes a row from the form (deleted on Save); a new one, and what was added under it, goes at once. */
  remove(key: string) {
    const n = this.added.get(key);
    if (n) {
      const drop = (k: string) => {
        this.added.delete(k);
        this.errors.delete(k);
        for (const c of [...this.added.values()]) if (c.parentKey === k) drop(c.key);
      };
      drop(key);
      this.touched.add(listKey(n.parentKey, n.field));
    } else {
      const m = this.model(key);
      if (!m) return;
      this.removed.set(key, { table: m.table, entity: m.entity, lk: m.lk });
      this.edits.delete(key);
      this.errors.delete(key);
      for (const c of [...this.added.values()]) if (c.parentKey === key) this.remove(c.key);
      this.touched.add(m.lk);
    }
    this.bump();
  }

  /** Moves the item at `from` to `to` (screen positions). */
  move(lk: string, from: number, to: number) {
    const keys = this.keys(lk);
    if (from === to || from < 0 || to < 0 || from >= keys.length || to >= keys.length) return;
    const k = keys.splice(from, 1)[0]!;
    keys.splice(to, 0, k);
    this.order.set(lk, keys);
    this.touched.add(lk);
    this.bump();
  }

  revert() {
    this.added.clear();
    this.edits.clear();
    this.removed.clear();
    this.order.clear();
    this.touched.clear();
    this.errors.clear();
    this.listErrors.clear();
    this.bump();
  }

  /* ---------------------------------------------------------------- checking and saving */

  /** Every row on screen with its table, parents before children. */
  private visibleRows(): { key: string; table: string; lk: string }[] {
    const out: { key: string; table: string; lk: string }[] = [];
    const lists = new Set<string>([...this.live.keys(), ...[...this.added.values()].map((n) => listKey(n.parentKey, n.field))]);
    for (const lk of lists) {
      for (const k of this.keys(lk)) {
        const n = this.added.get(k);
        const table = n?.table ?? this.model(k)?.table;
        if (table) out.push({ key: k, table, lk });
      }
    }
    return out;
  }

  /**
   * What the hooks would refuse, checked before any write: max length always; required and
   * min length unless the entry is a draft (`draft`). Marks the rows; returns how many failed.
   */
  check(draft: boolean): number {
    let bad = 0;
    for (const { key, table, lk } of this.visibleRows()) {
      const rules = this.rulesOf(table) ?? [];
      const errs: Record<string, string> = {};
      for (const r of rules) {
        if (r.kind === "component") continue;
        const v = this.value(key, r.name);
        if (empty(v)) {
          if (r.required && !draft) errs[r.name] = `${r.label} is required`;
          continue;
        }
        const len = [...String(v)].length;
        if (r.max_length !== null && len > r.max_length) errs[r.name] = `${r.label} can have at most ${r.max_length} characters (this has ${len})`;
        else if (r.min_length !== null && !draft && len < r.min_length) errs[r.name] = `${r.label} needs at least ${r.min_length} characters (this has ${len})`;
        else if (r.kind === "json") {
          try { JSON.parse(String(v)); } catch { errs[r.name] = `${r.label} isn't valid JSON`; }
        }
      }
      if (Object.keys(errs).length) {
        bad++;
        this.errors.set(key, errs);
        if (!this.openItem.get(lk) || !this.hasError(this.openItem.get(lk)!)) this.openItem.set(lk, key);
      } else this.errors.delete(key);
    }
    this.bump();
    return bad;
  }

  private fail(key: string, table: string, lk: string, error: { message: string; fieldErrors?: Record<string, string> }) {
    const rules = this.rulesOf(table) ?? null;
    const fe = fieldErrorsOf({ message: error.message, fieldErrors: error.fieldErrors }, rules);
    this.errors.set(key, Object.keys(fe).length ? fe : { "": refusalText(error.message) });
    if (!this.openItem.get(lk) || !this.hasError(this.openItem.get(lk)!)) this.openItem.set(lk, key);
    return Object.keys(fe).length > 0;
  }

  /**
   * Saves the component rows of the entry `rootId` (the entry's own fields are saved first by
   * the caller): inserts, parents before children; patches of changed fields and moved
   * positions; deletes, children before parents. Each step's writes go out together.
   */
  async save(rootId: string, w: Writer): Promise<SaveOutcome> {
    this.listErrors.clear();
    let wrote = 0, failed = 0, fieldErrors = false;
    let message: string | null = null;
    const note = (msg: string, isField: boolean) => { failed++; message ??= refusalText(msg); fieldErrors ||= isField; };

    // Positions: every touched list is numbered 1..n in screen order.
    const planned = new Map<string, number>();
    for (const lk of this.touched) this.keys(lk).forEach((k, i) => planned.set(k, i + 1));

    // 2. Inserts, a level at a time: a row waits for its parent's id.
    const ids = new Map<string, string>([[ROOT, rootId]]);
    const parentId = (pk: string): string | undefined => {
      if (ids.has(pk)) return ids.get(pk);
      const n = this.added.get(pk);
      if (n) return n.savedId;
      return this.removed.has(pk) ? undefined : pk;
    };
    let pending = [...this.added.values()].filter((n) => !n.savedId);
    for (;;) {
      const ready = pending.filter((n) => parentId(n.parentKey) !== undefined);
      if (ready.length === 0) break;
      pending = pending.filter((n) => !ready.includes(n));
      await Promise.all(ready.map(async (n) => {
        const pid = parentId(n.parentKey)!;
        const lk = listKey(n.parentKey, n.field);
        const values: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(n.values)) if (!empty(v)) values[k] = v;
        values[n.column] = n.parentKey === ROOT ? Number(pid) : pid;
        values.position = planned.get(n.key) ?? Math.max(1, this.keys(lk).indexOf(n.key) + 1);
        const res = await w.create(n.entity, values);
        if (res.ok) {
          const id = String((res.value as { id?: unknown } | undefined)?.id ?? "");
          n.savedId = id;
          ids.set(n.key, id);
          this.errors.delete(n.key);
          wrote++;
        } else {
          note(res.error.message, this.fail(n.key, n.table, lk, res.error));
        }
      }));
    }

    // 3. Patches: changed fields, and the numbers of moved rows.
    const patches: { key: string; m: NonNullable<ReturnType<ComponentDraft["model"]>>; fields: Record<string, unknown> }[] = [];
    for (const [lk, l] of this.live) {
      for (const row of l.rows) {
        if (this.removed.has(row.id)) continue;
        const fields = { ...(this.edits.get(row.id) ?? {}) };
        const p = this.touched.has(lk) ? planned.get(row.id) : undefined;
        if (p !== undefined && row.position !== p) fields.position = p;
        if (Object.keys(fields).length) patches.push({ key: row.id, m: { row, table: l.table, entity: l.entity, lk }, fields });
      }
    }
    await Promise.all(patches.map(async ({ key, m, fields }) => {
      const res = await w.patch(m.row, fields);
      if (res.ok) {
        this.edits.delete(key);
        this.errors.delete(key);
        wrote++;
      } else {
        note(res.error.message, this.fail(key, m.table, m.lk, res.error));
      }
    }));

    // 4. Deletes: each removed row with everything under it, deepest rows first.
    const levels: { row: RowModel; key: string; lk: string }[][] = [];
    const collect = async (row: RowModel, table: string, depth: number, key: string, lk: string) => {
      (levels[depth] ??= []).push({ row, key, lk });
      for (const cr of (this.rulesOf(table) ?? []).filter(isComponentRule)) {
        for (const child of await w.children(cr.entity, cr.column, row.id)) await collect(child, cr.component, depth + 1, key, lk);
      }
    };
    for (const [key, r] of this.removed) {
      const m = this.model(key);
      if (m) await collect(m.row, r.table, 0, key, r.lk);
    }
    const refusedRoots = new Set<string>();
    for (let d = levels.length - 1; d >= 0; d--) {
      await Promise.all((levels[d] ?? []).map(async ({ row, key, lk }) => {
        if (refusedRoots.has(key)) return;
        const res = await w.remove(row);
        if (res.ok) wrote++;
        else {
          refusedRoots.add(key);
          this.listErrors.set(lk, refusalText(res.error.message));
          note(res.error.message, false);
        }
      }));
    }
    for (const key of [...this.removed.keys()]) if (!refusedRoots.has(key)) this.removed.delete(key);

    // A list is numbered again only while something in it is still unsaved.
    for (const lk of [...this.touched]) {
      const unsaved = this.keys(lk).some((k) => this.added.get(k) && !this.added.get(k)!.savedId)
        || [...this.removed.values()].some((r) => r.lk === lk);
      if (!unsaved) this.touched.delete(lk);
    }
    this.bump();
    return { ok: failed === 0, wrote, failed, message, fieldErrors };
  }
}

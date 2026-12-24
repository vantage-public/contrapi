import { fieldErrorsOf, refusalText } from "../form";
import type { FieldRule } from "../fields";
import type { RowModel, Writer } from "../componentDraft";

/*
 * Relation fields in the edit form (agents/chunks/03-relations/notes/relation-field.md).
 *
 * A to-one relation (plan.product) is a column of the entry: its value lives in the entry's
 * draft and Save sends it with the other fields. An inverse to-many relation (product.plans)
 * is stored on the other entries: `RelationDraft` stages it here (added, removed, the order on
 * screen) and its Save patches each connected, removed or moved entry after the entry itself.
 * A storing-side list (article.categories, component links) is a list of the ComponentDraft
 * instead; the list UI (`RelationList`) takes either through `RelationListSource`.
 */

/** A relation field as describe_fields sends it (lib/content.rhai `relation_rule`). */
export type RelationRule = FieldRule & {
  kind: "relation";
  target: string;
  /** the API entity the picker reads, and its title column */
  target_entity: string;
  target_title: string;
  /** the target has draft & publish: its rows show a status badge */
  target_dp: boolean;
  to_many: boolean;
  single: boolean;
  /** stored on the other side: the field writes `target_column` / `position_column` on `entity`'s rows */
  inverse: boolean;
  entity: string;
  /** a to-one: the entry's own column Save writes */
  column: string | null;
  target_column: string;
  position_column: string | null;
};

export const isRelationRule = (r: FieldRule): r is RelationRule => r.kind === "relation";
/** A to-one relation stored on the entry: a field of the entry's draft, under `column`. */
export const isToOneRule = (r: FieldRule): r is RelationRule & { column: string } =>
  isRelationRule(r) && !r.to_many && !r.inverse && Boolean(r.column);
/** A to-many relation stored on the other entries (product.plans, product.categories). */
export const isInverseListRule = (r: FieldRule): r is RelationRule & { position_column: string } =>
  isRelationRule(r) && r.to_many && r.inverse && Boolean(r.position_column);

/** The entry columns a form's rules write: a to-one relation writes its column, not its name. */
export const writtenColumn = (r: FieldRule): string => (isToOneRule(r) ? r.column : r.name);

/**
 * A refusal under its field: the server's field errors keyed by a column move to the relation
 * field that writes it; a relation refusal ("The chosen product …") goes under the to-one field.
 */
export function relationErrors(errors: Record<string, string>, message: string, rules: FieldRule[] | null): Record<string, string> {
  const out = { ...errors };
  for (const r of rules ?? []) {
    if (!isToOneRule(r)) continue;
    if (out[r.column] !== undefined) { out[r.name] = out[r.column]!; delete out[r.column]; }
  }
  const text = refusalText(message);
  if (Object.keys(out).length === 0 && text.startsWith("The chosen ")) {
    const ones = (rules ?? []).filter(isToOneRule);
    if (ones.length === 1) out[ones[0]!.name] = text;
  }
  return out;
}

/** A refused entry write's messages by field name (`fieldErrorsOf`, relations moved to their field). */
export const entryErrors = (error: { message: string; fieldErrors?: Record<string, string> }, rules: FieldRule[] | null) =>
  relationErrors(fieldErrorsOf(error, rules), error.message, rules);

/** The columns of the entry its to-one relation fields write (added to the form's field names). */
export const toOneColumns = (rules: FieldRule[] | null): string[] => (rules ?? []).filter(isToOneRule).map((r) => r.column);

/** One related entry on screen: the row's id, its document, title and status. */
export type LinkItem = {
  key: string;
  documentId: string;
  title: string;
  status?: unknown;
  /** its place in the list on the server (null for one added here) */
  position: number | null;
  /** the record to patch (an inverse list's rows are the other entries themselves) */
  model: RowModel;
};

/** What a list shows and how it changes: the inverse draft, or (next) a ComponentDraft list. */
export type RelationListSource = {
  keys(lk: string): string[];
  item(lk: string, key: string): LinkItem | null;
  isUnsaved(lk: string, key: string): boolean;
  move(lk: string, from: number, to: number): void;
  remove(lk: string, key: string): void;
  error(lk: string): string | null;
  rowError(lk: string, key: string): string | null;
  isLoaded(lk: string): boolean;
};

type ListState = {
  live: LinkItem[];
  loaded: boolean;
  /** added here, in the order added; `saved` once Save connected it, until it arrives */
  added: (LinkItem & { saved?: boolean })[];
  /** removed here; true once Save disconnected it, until it leaves */
  removed: Map<string, boolean>;
  /** the order on screen once the user moved or added something */
  order: string[] | null;
  /** Save wrote everything staged; the screen waits for the server to catch up */
  clean: boolean;
  error: string | null;
  rowErrors: Map<string, string>;
};

const fresh = (): ListState => ({ live: [], loaded: false, added: [], removed: new Map(), order: null, clean: false, error: null, rowErrors: new Map() });

export type RelationSaveOutcome = { ok: boolean; wrote: number; failed: number; message: string | null };

/** The staged changes of a form's inverse relation lists, one list per field name. */
export class RelationDraft implements RelationListSource {
  private version = 0;
  private listeners = new Set<() => void>();
  private lists = new Map<string, ListState>();

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  getVersion = () => this.version;
  private bump() {
    this.version++;
    for (const fn of this.listeners) fn();
  }
  private list(lk: string): ListState {
    let l = this.lists.get(lk);
    if (!l) { l = fresh(); this.lists.set(lk, l); }
    return l;
  }

  /** The list's rows from the server, in their order. Saved changes are dropped once they arrive. */
  setLive(lk: string, rows: LinkItem[]) {
    const l = this.list(lk);
    l.live = rows;
    l.loaded = true;
    const ids = rows.map((r) => r.key);
    l.added = l.added.filter((a) => !(a.saved && ids.includes(a.key)));
    for (const [k, saved] of [...l.removed]) if (saved && !ids.includes(k)) l.removed.delete(k);
    if (l.order && (l.clean || !this.listDirty(l))) {
      // The server's order is the one on screen again: follow the server.
      const shown = this.keysOf(l);
      if (shown.filter((k) => ids.includes(k)).join() === ids.filter((k) => !l.removed.has(k)).join()) l.order = null;
    }
    this.bump();
  }

  private keysOf(l: ListState): string[] {
    const known = new Map<string, true>();
    for (const r of l.live) known.set(r.key, true);
    for (const a of l.added) known.set(a.key, true);
    const base = [...l.live.map((r) => r.key), ...l.added.map((a) => a.key).filter((k) => !l.live.some((r) => r.key === k))];
    const keys = l.order ? [...l.order.filter((k) => known.has(k)), ...base.filter((k) => !l.order!.includes(k))] : base;
    return keys.filter((k) => !l.removed.has(k));
  }

  keys(lk: string): string[] { return this.keysOf(this.list(lk)); }
  isLoaded(lk: string) { return this.list(lk).loaded; }
  error(lk: string) { return this.list(lk).error; }
  rowError(lk: string, key: string) { return this.list(lk).rowErrors.get(key) ?? null; }

  item(lk: string, key: string): LinkItem | null {
    const l = this.list(lk);
    return l.added.find((a) => a.key === key) ?? l.live.find((r) => r.key === key) ?? null;
  }

  isUnsaved(lk: string, key: string) {
    const l = this.list(lk);
    const a = l.added.find((x) => x.key === key);
    return Boolean(a && !a.saved);
  }

  /** The document ids on screen (the picker leaves them out). */
  documentIds(lk: string): string[] {
    return this.keys(lk).map((k) => this.item(lk, k)?.documentId).filter((d): d is string => Boolean(d));
  }

  /** The rows from the server appear on screen in another order than the server's. */
  private reordered(l: ListState): boolean {
    const isLive = (k: string) => l.live.some((r) => r.key === k) && !l.added.some((a) => a.key === k);
    const shown = this.keysOf(l).filter(isLive);
    const server = l.live.map((r) => r.key).filter((k) => !l.removed.has(k));
    return shown.join() !== server.join();
  }

  /**
   * Whether Save numbers the whole list again: something was moved, or an added entry sits
   * above one from the server. Otherwise each added entry simply goes last (the plan and
   * category hooks give it the next place), and nothing else is written: adding your own plan
   * to a product doesn't touch the plans around it.
   */
  private renumbers(l: ListState): boolean {
    if (this.reordered(l)) return true;
    const keys = this.keysOf(l);
    const firstNew = keys.findIndex((k) => l.added.some((a) => a.key === k && !a.saved));
    if (firstNew < 0) return false;
    return keys.slice(firstNew).some((k) => !l.added.some((a) => a.key === k && !a.saved));
  }

  /** Existing rows whose place changes when the list is numbered again: [row, new position]. */
  private moves(l: ListState): [LinkItem, number][] {
    const out: [LinkItem, number][] = [];
    this.keysOf(l).forEach((k, i) => {
      const r = l.live.find((x) => x.key === k);
      if (r && !l.added.some((a) => a.key === k) && r.position !== i + 1) out.push([r, i + 1]);
    });
    return out;
  }

  private listDirty(l: ListState): boolean {
    if (l.added.some((a) => !a.saved)) return true;
    if ([...l.removed.values()].some((saved) => !saved)) return true;
    return l.order !== null && !l.clean && this.reordered(l);
  }

  get isDirty(): boolean {
    for (const l of this.lists.values()) if (this.listDirty(l)) return true;
    return false;
  }

  private touch(l: ListState) {
    l.clean = false;
    l.error = null;
  }

  /** Adds an entry at the end (one removed before comes back at the end). */
  add(lk: string, item: LinkItem) {
    const l = this.list(lk);
    const before = this.keysOf(l);
    if (before.includes(item.key)) return;
    this.touch(l);
    if (l.removed.has(item.key)) l.removed.delete(item.key);
    else if (!l.live.some((r) => r.key === item.key)) l.added.push({ ...item, position: null });
    l.order = [...before, item.key];
    this.bump();
  }

  remove(lk: string, key: string) {
    const l = this.list(lk);
    this.touch(l);
    l.rowErrors.delete(key);
    const i = l.added.findIndex((a) => a.key === key);
    if (i >= 0 && !l.added[i]!.saved) l.added.splice(i, 1);
    else l.removed.set(key, false);
    if (l.order) l.order = l.order.filter((k) => k !== key);
    this.bump();
  }

  move(lk: string, from: number, to: number) {
    const l = this.list(lk);
    const keys = this.keysOf(l);
    if (from === to || from < 0 || to < 0 || from >= keys.length || to >= keys.length) return;
    const k = keys.splice(from, 1)[0]!;
    keys.splice(to, 0, k);
    this.touch(l);
    l.order = keys;
    this.bump();
  }

  revert() {
    for (const l of this.lists.values()) {
      l.added = l.added.filter((a) => a.saved);
      for (const [k, saved] of [...l.removed]) if (!saved) l.removed.delete(k);
      l.order = null;
      l.clean = false;
      l.error = null;
      l.rowErrors.clear();
    }
    this.bump();
  }

  /**
   * Saves one inverse list of the entry `documentId`: each added entry gets the entry and its
   * place, each removed one loses both, each moved one gets its new place. Every write is
   * judged on the entry it changes (Q1): a refused one keeps its change staged and its message
   * shows under the field; the others stay saved.
   */
  async save(lk: string, rule: RelationRule & { position_column: string }, documentId: string, w: Pick<Writer, "patch">): Promise<RelationSaveOutcome> {
    const l = this.list(lk);
    if (!this.listDirty(l)) return { ok: true, wrote: 0, failed: 0, message: null };
    l.error = null;
    l.rowErrors.clear();
    const keys = this.keysOf(l);
    const renumber = this.renumbers(l);
    type Write = { key: string; model: RowModel; fields: Record<string, unknown>; done: () => void };
    // Added entries in screen order; without renumbering one at a time, so each goes last.
    const adds: Write[] = l.added.filter((x) => !x.saved)
      .sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key))
      .map((a) => ({
        key: a.key, model: a.model,
        fields: renumber
          ? { [rule.target_column]: documentId, [rule.position_column]: keys.indexOf(a.key) + 1 }
          : { [rule.target_column]: documentId },
        done: () => { a.saved = true; },
      }));
    const others: Write[] = [];
    if (renumber) {
      for (const [r, p] of this.moves(l)) others.push({ key: r.key, model: r.model, fields: { [rule.position_column]: p }, done: () => undefined });
    }
    for (const [k, saved] of l.removed) {
      if (saved) continue;
      const r = l.live.find((x) => x.key === k);
      if (!r) { l.removed.delete(k); continue; }
      others.push({
        key: k, model: r.model,
        fields: { [rule.target_column]: null, [rule.position_column]: null },
        done: () => { l.removed.set(k, true); },
      });
    }
    let wrote = 0, failed = 0;
    let message: string | null = null;
    const run = async (x: Write) => {
      const res = await w.patch(x.model, x.fields);
      if (res.ok) { x.done(); wrote++; return; }
      failed++;
      const text = refusalText(res.error.message);
      message ??= text;
      l.rowErrors.set(x.key, text);
    };
    if (renumber) await Promise.all([...adds, ...others].map(run));
    else {
      await Promise.all(others.map(run));
      for (const x of adds) await run(x);
    }
    l.error = message;
    l.clean = failed === 0;
    this.bump();
    return { ok: failed === 0, wrote, failed, message };
  }
}

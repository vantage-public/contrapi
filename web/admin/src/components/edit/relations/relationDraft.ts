import { fieldErrorsOf, refusalText } from "../form";
import type { FieldRule } from "../fields";
import { ROOT, listKey, type ComponentDraft, type ComponentRule, type RowModel, type Writer } from "../componentDraft";

/*
 * Relation fields in the edit form (agents/chunks/03-relations/notes/relation-field.md).
 *
 * A to-one relation (plan.product) is a column of the entry: its value lives in the entry's
 * draft and Save sends it with the other fields. An inverse to-many relation (product.plans)
 * is stored on the other entries: `RelationDraft` stages it here (added, removed, the order on
 * screen) and its Save patches each connected, removed or moved entry after the entry itself.
 * A storing-side list (article.categories, component links) is a list of the ComponentDraft
 * instead (`LinkListSource`); the list UI (`RelationList`) takes either through
 * `RelationListSource`. An inverse list over a link table (category.articles) is a
 * `RelationDraft` list whose Save creates and deletes link rows under the other entries.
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
  /** the target has locales: the picker and reads keep to the entry's (false for logo) */
  target_localized?: boolean;
  to_many: boolean;
  single: boolean;
  /** stored on the other side: the field writes `target_column` / `position_column` on `entity`'s rows */
  inverse: boolean;
  entity: string;
  /** a to-one: the entry's own column Save writes */
  column: string | null;
  target_column: string;
  position_column: string | null;
  /** Chunk 03: the list's rows are link rows of this link table (article_category) */
  link?: boolean;
  component?: string;
  /** an inverse link list: the link's column holding the other entry's draft id (article_id) */
  link_column?: string;
  /** the link row's columns naming the related entry (`category.name`, `article.document_id`) */
  title_column?: string;
  document_column?: string;
};

export const isRelationRule = (r: FieldRule): r is RelationRule => r.kind === "relation";
/** A to-one relation stored on the entry: a field of the entry's draft, under `column`. */
export const isToOneRule = (r: FieldRule): r is RelationRule & { column: string } =>
  isRelationRule(r) && !r.to_many && !r.inverse && Boolean(r.column);
/** A to-many relation stored on the other entries (product.plans, product.categories). */
export const isInverseListRule = (r: FieldRule): r is RelationRule & { position_column: string } =>
  isRelationRule(r) && r.to_many && r.inverse && Boolean(r.position_column);

/** A to-many relation stored on this entry as link rows (article.categories): a ComponentDraft list. */
export const isStoringListRule = (r: FieldRule): r is RelationRule & { component: string; column: string; position_column: string } =>
  isRelationRule(r) && r.to_many && !r.inverse && Boolean(r.link && r.component && r.column && r.position_column);
/** An inverse list over a link table (category.articles): link rows created under the other entries. */
export const isInverseLinkRule = (r: FieldRule): r is RelationRule & { position_column: string; link_column: string } =>
  isInverseListRule(r) && Boolean(r.link && r.link_column);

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
    // A removed row of the same entry comes back (in a link list the row's key is the link's,
    // the picked option's the entry's): one link per pair.
    const back = l.live.find((r) => r.documentId === item.documentId && l.removed.has(r.key));
    const key = back ? back.key : item.key;
    if (l.removed.has(key)) l.removed.delete(key);
    else if (!l.live.some((r) => r.key === key)) l.added.push({ ...item, position: null });
    l.order = [...before.filter((k) => k !== key), key];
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
  async save(lk: string, rule: RelationRule & { position_column: string }, documentId: string, w: Pick<Writer, "patch" | "create" | "remove">): Promise<RelationSaveOutcome> {
    const l = this.list(lk);
    if (!this.listDirty(l)) return { ok: true, wrote: 0, failed: 0, message: null };
    l.error = null;
    l.rowErrors.clear();
    const keys = this.keysOf(l);
    const renumber = this.renumbers(l);
    // An inverse link list (category.articles) writes link rows: an added entry is a new link
    // under its draft (`link_column`), a removed one deletes its link, a moved one patches its
    // link's place. Otherwise the other entries' own rows are patched (product.plans).
    const linkColumn = rule.link ? rule.link_column : undefined;
    type Write = { key: string; model: RowModel; fields: Record<string, unknown>; op: "patch" | "create" | "remove"; done: () => void };
    // Added entries in screen order; without renumbering one at a time, so each goes last.
    const adds: Write[] = l.added.filter((x) => !x.saved)
      .sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key))
      .map((a) => {
        const fields: Record<string, unknown> = linkColumn
          ? { [linkColumn]: Number(a.model.id), [rule.target_column]: documentId }
          : { [rule.target_column]: documentId };
        if (renumber) fields[rule.position_column] = keys.indexOf(a.key) + 1;
        return { key: a.key, model: a.model, fields, op: linkColumn ? "create" : "patch", done: () => { a.saved = true; } };
      });
    const moves: Write[] = [];
    if (renumber) {
      for (const [r, p] of this.moves(l)) moves.push({ key: r.key, model: r.model, fields: { [rule.position_column]: p }, op: "patch", done: () => undefined });
    }
    const removes: Write[] = [];
    for (const [k, saved] of l.removed) {
      if (saved) continue;
      const r = l.live.find((x) => x.key === k);
      if (!r) { l.removed.delete(k); continue; }
      removes.push({
        key: k, model: r.model,
        fields: linkColumn ? {} : { [rule.target_column]: null, [rule.position_column]: null },
        op: linkColumn ? "remove" : "patch",
        done: () => { l.removed.set(k, true); },
      });
    }
    let wrote = 0, failed = 0;
    let message: string | null = null;
    const run = async (x: Write) => {
      const res = x.op === "create" ? await w.create(rule.entity, x.fields)
        : x.op === "remove" ? await w.remove(x.model) : await w.patch(x.model, x.fields);
      if (res.ok) { x.done(); wrote++; return; }
      failed++;
      const text = refusalText(res.error.message);
      message ??= text;
      l.rowErrors.set(x.key, text);
    };
    // Removals first (a link removed and added back never meets its old self), then the rest.
    await Promise.all(removes.map(run));
    if (renumber) await Promise.all([...adds, ...moves].map(run));
    else for (const x of adds) await run(x);
    l.error = message;
    l.clean = failed === 0;
    this.bump();
    return { ok: failed === 0, wrote, failed, message };
  }
}

/**
 * A storing-side relation list (article.categories) over the edit form's ComponentDraft: its
 * rows are link rows of `rule.component` under the entry (`listKey(ROOT, rule.name)`), so Save,
 * Discard, the unsaved-changes guard and ⌘S already cover them. A new link is a new row naming
 * the picked entry; a removed one is deleted; a move renumbers `position`. Refusals come back as
 * the draft's list and row errors.
 */
export class LinkListSource implements RelationListSource {
  /** Titles of rows added here (the link row's dotted title arrives only once it is saved). */
  private titles = new Map<string, { title: string; status?: unknown }>();
  /** The listed targets' statuses by document id (a link row carries none of its own). */
  private statuses: Record<string, unknown> = {};
  /**
   * `parentKey`: the row the links hang from, ROOT for the entry (article.categories) or a
   * component row's key (chunk 03: a pricing block's plans, a social media card's logos).
   */
  constructor(private draft: ComponentDraft, private rule: RelationRule & { component: string; column: string; position_column: string },
    private parentKey: string = ROOT) {}

  get lk() { return listKey(this.parentKey, this.rule.name); }
  setStatuses(s: Record<string, unknown>) { this.statuses = s; }
  private componentRule(): ComponentRule {
    const r = this.rule;
    return {
      name: r.name, kind: "component", label: r.label, required: false, max_length: null, min_length: null,
      target: null, default: null, hint: null, component: r.component, single: false, entity: r.entity,
      column: r.column, main_field: r.target_column,
    };
  }

  keys(lk: string) { return this.draft.keys(lk); }
  isLoaded(lk: string) { return this.draft.isLoaded(lk); }
  isUnsaved(_lk: string, key: string) { return this.draft.isUnsaved(key); }
  move(lk: string, from: number, to: number) { this.draft.move(lk, from, to); }
  remove(_lk: string, key: string) { this.draft.remove(key); }
  error(lk: string) { return this.draft.listError(lk); }
  rowError(_lk: string, key: string) {
    const e = this.draft.errorsOf(this.draft.currentKey(key));
    return e[""] ?? Object.values(e)[0] ?? null;
  }

  item(_lk: string, key: string): LinkItem | null {
    const doc = this.draft.value(key, this.rule.target_column);
    if (doc === null || doc === undefined) return null;
    const mine = this.titles.get(key) ?? this.titles.get(this.adoptedFrom(key) ?? "");
    const dotted = this.rule.title_column ? this.draft.value(key, this.rule.title_column) : null;
    const title = mine?.title ?? (dotted === null || dotted === undefined || String(dotted) === "" ? "Untitled" : String(dotted));
    const pos = this.draft.value(key, "position");
    return { key, documentId: String(doc), title, status: mine?.status ?? this.statuses[String(doc)], position: typeof pos === "number" ? pos : null, model: { id: key } };
  }

  private adoptedFrom(key: string): string | null {
    for (const k of this.titles.keys()) if (this.draft.currentKey(k) === key) return k;
    return null;
  }

  /** The document ids on screen (the picker leaves them out). */
  documentIds(lk: string): string[] {
    return this.keys(lk).map((k) => this.draft.value(k, this.rule.target_column)).filter((d): d is string => typeof d === "string" && d !== "");
  }

  /** Adds a link to the picked entry at the end of the list. */
  add(o: { documentId: string; title: string; status?: unknown }): string {
    // A link removed on screen and picked again comes back (one link per pair).
    const back = this.draft.removedIn(this.lk).find((k) => this.draft.value(k, this.rule.target_column) === o.documentId);
    if (back) { this.draft.restore(back); return back; }
    const key = this.draft.add(this.parentKey, this.componentRule());
    this.titles.set(key, { title: o.title, status: o.status });
    this.draft.set(key, this.rule.target_column, o.documentId);
    return key;
  }
}

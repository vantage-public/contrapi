import { Combobox, createListCollection } from "@ark-ui/react/combobox";
import { Portal } from "@ark-ui/react/portal";
import { observer, useCollection, useWindow } from "@vantage-ui/client/react";
import { ChevronDown, GripVertical, Plus, X } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { entityOf, useDb, type ContentRow } from "../../../db";
import { mayCreate, usePerson } from "../../../person";
import { StatusBadge } from "../../ui";
import { useDraftVersion, useReorder } from "../components";
import { ROOT, listKey, type ComponentDraft, type RowModel } from "../componentDraft";
import {
  LinkListSource, isInverseListRule, isStoringListRule, type LinkItem, type RelationDraft, type RelationListSource, type RelationRule,
} from "./relationDraft";
import { useOpenRelated } from "./related";

/*
 * The relation field (agents/chunks/03-relations/notes/relation-field.md, "Components"):
 * "<Label> (<count>)", the picker, then the ordered list (to-many) or the one item (to-one).
 * Read-only (the Published tab, people without save_entry): no picker, no drag, no Remove.
 * A title opens the related entry in the "Edit a relation" dialog (`onOpen`, from the form's
 * `RelatedEntryContext`); it stays plain text outside a form and for an entry that is gone.
 */

const PAGE = 20;
const untitled = (v: unknown) => (v === null || v === undefined || String(v) === "" ? "Untitled" : String(v));

/** The entry a relation field belongs to. `model` is its row (null while it is being created). */
export type RelationEntry = { locale: string | null; model: ContentRow | null };

/** One option of the picker: a target entry's list row. */
export type PickOption = { id: string; documentId: string; title: string; status: unknown; model: ContentRow };

function Label({ text, count }: { text: string; count?: number }) {
  return <span className="text-xs font-semibold text-neutral-800">{text}{count !== undefined && ` (${count})`}</span>;
}

/* ---------------------------------------------------------------- the picker */

/**
 * "Add a relation": the target's list rows in the entry's locale (drafts of D&P targets),
 * searched over every text field (`search_text`, Q7), the ones shown left out, by title, 20 at a
 * time with more on scroll. It reads nothing until it opens.
 * "Create a relation" (Q5) under the options opens the target's create form in a dialog (the
 * form's `RelatedEntryContext`), its title filled with the search text; the new entry is handed
 * to `onPick` as a picked one, so it is staged until the form's Save. Offered to people who may
 * create entries (the list view's "Create new entry" rule), never outside an edit form.
 */
export function RelationPicker({ rule, locale, exclude, onPick, disabled = false }: {
  rule: RelationRule; locale: string | null; exclude: string[]; onPick: (o: PickOption) => void; disabled?: boolean;
}) {
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState(PAGE);
  const [opts, setOpts] = useState<OptionsState>({ items: [], loading: true, more: false, error: null });
  const related = useOpenRelated();
  const person = usePerson();
  const canCreate = Boolean(related?.create) && mayCreate(person);
  const create = () => {
    const title = input.trim();
    setOpen(false);
    setInput("");
    related?.create?.({
      type: rule.target, entity: rule.target_entity, locale: rule.target_localized === false ? null : locale,
      titleColumn: rule.target_title, title, onCreated: onPick,
    });
  };
  useEffect(() => {
    const h = setTimeout(() => { setTerm(input.trim()); setSize(PAGE); }, 250);
    return () => clearTimeout(h);
  }, [input]);
  const collection = useMemo(
    () => createListCollection({ items: opts.items, itemToValue: (o) => o.id, itemToString: (o) => o.title }),
    [opts.items],
  );
  return (
    <Combobox.Root
      collection={collection}
      inputValue={input}
      onInputValueChange={(d) => setInput(d.inputValue)}
      open={open}
      onOpenChange={(d) => setOpen(d.open)}
      value={[]}
      onValueChange={(d) => {
        const o = d.items[0] as PickOption | undefined;
        if (o) onPick(o);
        setInput("");
      }}
      openOnClick
      disabled={disabled}
      selectionBehavior="clear"
      positioning={{ sameWidth: true }}
      className="w-full"
    >
      {open && <OptionsLoader rule={rule} locale={locale} term={term} exclude={exclude} size={size} onChange={setOpts} />}
      <Combobox.Control className="flex items-center rounded border border-neutral-200 bg-neutral-0 focus-within:border-primary-600 focus-within:ring-2 focus-within:ring-primary-200">
        <Combobox.Input
          placeholder="Add a relation"
          aria-label={`Add a relation to ${rule.label}`}
          onClick={() => setOpen(true)}
          className="min-w-0 flex-1 bg-transparent px-3 py-2 text-neutral-800 outline-none placeholder:text-neutral-500"
        />
        <Combobox.Trigger aria-label="Show relations" className="px-2 text-neutral-500"><ChevronDown size={14} /></Combobox.Trigger>
      </Combobox.Control>
      <Portal>
        <Combobox.Positioner>
          <Combobox.Content
            className="z-50 max-h-72 overflow-y-auto rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none"
            onScroll={(e) => {
              const el = e.currentTarget;
              if (opts.more && !opts.loading && el.scrollTop + el.clientHeight >= el.scrollHeight - 40) setSize((s) => s + PAGE);
            }}
          >
            {opts.items.map((o) => (
              <Combobox.Item key={o.id} item={o} className="flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 data-[highlighted]:bg-primary-100">
                <Combobox.ItemText className="truncate text-sm text-neutral-800">{o.title}</Combobox.ItemText>
                {rule.target_dp && <StatusBadge status={o.status} />}
              </Combobox.Item>
            ))}
            {opts.error ? <p role="alert" className="px-3 py-2 text-sm text-red-600">{opts.error}</p>
              : opts.loading ? <p className="px-3 py-2 text-sm text-neutral-600">Relations are loading</p>
                : opts.items.length === 0 ? <p className="px-3 py-2 text-sm text-neutral-600">No relations available</p> : null}
            {canCreate && (
              <button
                type="button"
                onPointerDown={(e) => e.preventDefault()}
                onClick={create}
                className="mt-1 flex w-full items-center gap-2 border-t border-neutral-150 px-3 py-2 text-left text-sm font-semibold text-primary-600 hover:bg-primary-100"
              >
                <Plus size={14} /> Create a relation
              </button>
            )}
          </Combobox.Content>
        </Combobox.Positioner>
      </Portal>
    </Combobox.Root>
  );
}

type OptionsState = { items: PickOption[]; loading: boolean; more: boolean; error: string | null };

/** The picker's window of options, read while it is open. Renders nothing. */
const OptionsLoader = observer(({ rule, locale, term, exclude, size, onChange }: {
  rule: RelationRule; locale: string | null; term: string; exclude: string[]; size: number; onChange: (s: OptionsState) => void;
}) => {
  const db = useDb();
  const where: Record<string, unknown> = { is_list_row: true };
  if (locale && rule.target_localized !== false) where.locale = locale;
  if (term) where.search_text = { like: term };
  if (exclude.length) where.document_id = { not_in: exclude };
  const win = useWindow<ContentRow>(entityOf(db, rule.target_entity).where(where).sort(rule.target_title, "asc"), 0, size);
  const items: PickOption[] = win.items.filter((r): r is ContentRow => Boolean(r)).map((r) => ({
    id: String(r.id), documentId: String(r.document_id ?? ""), title: untitled(r[rule.target_title]), status: r.status, model: r,
  }));
  const sig = items.map((o) => `${o.id}|${o.title}|${String(o.status)}`).join(",");
  const loading = !win.settled;
  const more = !(win.lengthExact && win.length <= size);
  const error = win.error ?? null;
  useEffect(() => {
    onChange({ items, loading, more, error });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, loading, more, error]);
  return null;
});

/* ---------------------------------------------------------------- one item */

/** A related entry: drag handle (to-many), title, status badge (D&P targets), Remove. */
export function RelationItem({ title, status, showStatus, unsaved, error, readOnly, onRemove, handle, onOpen }: {
  title: string; status?: unknown; showStatus: boolean; unsaved?: boolean; error?: string | null;
  readOnly: boolean; onRemove?: () => void; handle?: React.ReactNode;
  /** opens the related entry's dialog (relation-field.md "RelatedEntryDialog") */
  onOpen?: () => void;
}) {
  const text = `min-w-0 flex-1 truncate text-sm ${error ? "text-red-700" : "text-neutral-800"}`;
  return (
    <div className={`flex flex-col gap-1 px-3 py-2 ${error ? "bg-red-50" : "bg-neutral-0"}`}>
      <div className="flex min-h-7 items-center gap-2">
        {handle}
        {onOpen ? (
          <span className="min-w-0 flex-1 truncate">
            <button type="button" onClick={onOpen} title={`Edit ${title}`} aria-label={`Edit ${title}`}
              className={`${text} max-w-full text-left hover:text-primary-600 hover:underline`}>{title}</button>
          </span>
        ) : <span className={text} title={title}>{title}</span>}
        {unsaved && <span className="shrink-0 rounded bg-neutral-100 px-1.5 text-[10px] font-semibold uppercase text-neutral-600">New</span>}
        {showStatus && <span className="shrink-0"><StatusBadge status={status} /></span>}
        {!readOnly && onRemove && (
          <button type="button" aria-label={`Remove ${title}`} title="Remove" onClick={onRemove}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-neutral-600 hover:bg-neutral-100 hover:text-red-600">
            <X size={14} />
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

/* ---------------------------------------------------------------- to-many: the ordered list */

/**
 * The related entries in order: 5 rows, then the list scrolls (Q6). Drag on the handle, or the
 * keyboard on it (Space or Enter grabs and drops, arrows move, Escape cancels), announced.
 */
export function RelationList({ rule, source, lk, readOnly, locale }: {
  rule: RelationRule; source: RelationListSource; lk: string; readOnly: boolean; locale: string | null;
}) {
  const related = useOpenRelated();
  const keys = source.keys(lk);
  const name = (k: string) => source.item(lk, k)?.title ?? "Item";
  const { dragFrom, setDragFrom, over, setOver, grab, setGrab, announce, handles, onHandleKey } =
    useReorder(source, lk, keys, name, readOnly, () => undefined);
  if (!source.isLoaded(lk)) return <div aria-label="Loading" className="h-11 animate-pulse rounded border border-neutral-150 bg-neutral-100" />;
  if (keys.length === 0) return null;
  return (
    <>
      <div aria-live="assertive" className="sr-only">{announce}</div>
      <ol aria-label={rule.label} className="max-h-[14.5rem] overflow-y-auto rounded border border-neutral-150">
        {keys.map((key, index) => {
          const it = source.item(lk, key);
          if (!it) return null;
          const dropHere = dragFrom !== null && over === index && over !== dragFrom;
          return (
            <li
              key={key}
              onDragOver={(e) => { if (dragFrom !== null) { e.preventDefault(); setOver(index); } }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragFrom !== null) source.move(lk, dragFrom, index);
                setDragFrom(null);
                setOver(null);
              }}
              className={`border-b border-neutral-150 last:border-b-0 ${dropHere ? "border-t-2 border-t-primary-600" : ""} ${dragFrom === index ? "opacity-50" : ""} ${grab?.key === key ? "bg-primary-100" : ""}`}
            >
              <RelationItem
                title={it.title}
                status={it.status}
                showStatus={rule.target_dp}
                unsaved={source.isUnsaved(lk, key)}
                error={source.rowError(lk, key)}
                readOnly={readOnly}
                onRemove={() => source.remove(lk, key)}
                onOpen={related && it.documentId ? () => related.open({ type: rule.target, documentId: it.documentId, locale }) : undefined}
                handle={readOnly ? undefined : (
                  <button
                    type="button"
                    ref={(el) => { handles.current.set(key, el); }}
                    aria-label={`Drag ${it.title}`}
                    title="Drag"
                    aria-pressed={grab?.key === key}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", key);
                      setDragFrom(index);
                    }}
                    onDragEnd={() => { setDragFrom(null); setOver(null); }}
                    onKeyDown={(e) => onHandleKey(e, key, index)}
                    onBlur={() => { if (grab?.key === key) setGrab(null); }}
                    className="flex h-7 w-7 shrink-0 cursor-grab items-center justify-center rounded text-neutral-600 hover:bg-neutral-100"
                  >
                    <GripVertical size={14} />
                  </button>
                )}
              />
            </li>
          );
        })}
      </ol>
    </>
  );
}

/* ---------------------------------------------------------------- the field */

/** Re-renders the caller when the staged relations change (fields, and Save's enabled state). */
export const useRelations = (d: RelationDraft) => useSyncExternalStore(d.subscribe, d.getVersion);

/**
 * An inverse to-many field (product.plans, product.categories): the other entries' rows that
 * name this entry, in their order (`position_column`), staged in `relations` until Save.
 */
export function InverseRelationField({ rule, entry, relations, readOnly }: {
  rule: RelationRule & { position_column: string }; entry: RelationEntry; relations: RelationDraft; readOnly: boolean;
}) {
  useRelations(relations);
  const lk = rule.name;
  const keys = relations.keys(lk);
  const error = relations.error(lk);
  return (
    <section className="flex flex-col gap-1" aria-label={rule.label}>
      {entry.model ? <InverseRows rule={rule} model={entry.model} relations={relations} locale={entry.locale} /> : <NoRows lk={lk} relations={relations} />}
      <Label text={rule.label} count={relations.isLoaded(lk) ? keys.length : undefined} />
      {!readOnly && (
        <RelationPicker rule={rule} locale={entry.locale} exclude={relations.documentIds(lk)}
          onPick={(o) => relations.add(lk, { key: o.id, documentId: o.documentId, title: o.title, status: o.status, position: null, model: o.model })} />
      )}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <RelationList rule={rule} source={relations} lk={lk} readOnly={readOnly} locale={entry.locale} />
      {readOnly && relations.isLoaded(lk) && keys.length === 0 && <p className="text-sm text-neutral-500">No relations</p>}
    </section>
  );
}

/** Reads an inverse list (the entry's has_many, sorted by its position column) into the draft. */
const InverseRows = observer(({ rule, model, relations, locale }: {
  rule: RelationRule & { position_column: string }; model: ContentRow; relations: RelationDraft; locale: string | null;
}) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const many = (model as any)[rule.name];
  const { items, loadState } = useCollection<ContentRow>(many.sort(rule.position_column, "asc"));
  const ready = loadState === "complete" || loadState === "partial";
  // Chunk 03: an inverse link list's rows are link rows (category.articles); the entry each names
  // is on the link (`document_column`, `title_column`), its status read once for the whole list.
  const docCol = rule.link ? rule.document_column ?? "document_id" : "document_id";
  const titleCol = rule.link ? rule.title_column ?? rule.target_title : rule.target_title;
  const [statuses, setStatuses] = useState<Record<string, unknown>>({});
  const docs = items.map((r) => String(r[docCol] ?? "")).filter((d) => d !== "");
  const rows: LinkItem[] = items.map((r) => ({
    key: String(r.id), documentId: String(r[docCol] ?? ""), title: untitled(r[titleCol]),
    status: rule.link ? statuses[String(r[docCol] ?? "")] : r.status,
    position: (r[rule.position_column] as number | null) ?? null, model: r,
  }));
  const sig = rows.map((r) => `${r.key}@${String(r.position)}|${r.title}|${String(r.status)}`).join(",");
  useEffect(() => {
    if (ready) relations.setLive(rule.name, rows);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, sig]);
  return rule.link && rule.target_dp && docs.length > 0
    ? <TargetStatuses rule={rule} docs={docs} locale={locale} onChange={setStatuses} />
    : null;
});

/**
 * The status of each listed target by document id, from one read of the target's list rows in
 * the entry's locale (a link row carries no status of its own). Renders nothing.
 */
const TargetStatuses = observer(({ rule, docs, locale, onChange }: {
  rule: RelationRule; docs: string[]; locale: string | null; onChange: (s: Record<string, unknown>) => void;
}) => {
  const db = useDb();
  const where: Record<string, unknown> = { is_list_row: true, document_id: { in: docs } };
  if (locale && rule.target_localized !== false) where.locale = locale;
  const { items } = useCollection<ContentRow>(entityOf(db, rule.target_entity).where(where));
  const map: Record<string, unknown> = {};
  for (const r of items) map[String(r.document_id ?? "")] = r.status;
  const sig = Object.entries(map).map(([k, v]) => `${k}=${String(v)}`).join(",");
  useEffect(() => {
    onChange(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return null;
});

/** An entry not created yet has no related rows. */
function NoRows({ lk, relations }: { lk: string; relations: RelationDraft }) {
  useEffect(() => { if (!relations.isLoaded(lk)) relations.setLive(lk, []); }, [lk, relations]);
  return null;
}

/**
 * A to-one field stored on the entry (plan.product): its value is the target's document id in
 * the entry's draft; picking replaces it, Remove empties it. The item reads the target's list
 * row (title and status) in the entry's locale.
 */
export function ToOneRelationField({ rule, entry, value, onChange, readOnly, error }: {
  rule: RelationRule; entry: RelationEntry; value: unknown; onChange: (v: string | null) => void; readOnly: boolean; error?: string | null;
}) {
  const doc = value === null || value === undefined || value === "" ? null : String(value);
  return (
    <section className="flex flex-col gap-1" aria-label={rule.label}>
      <Label text={rule.label} count={doc ? 1 : 0} />
      {!readOnly && (
        <RelationPicker rule={rule} locale={entry.locale} exclude={doc ? [doc] : []} onPick={(o) => onChange(o.documentId)} />
      )}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      {doc && (
        <div className="rounded border border-neutral-150">
          <ToOneItem rule={rule} documentId={doc} locale={entry.locale} readOnly={readOnly} onRemove={() => onChange(null)} />
        </div>
      )}
      {readOnly && !doc && <p className="text-sm text-neutral-500">No relation</p>}
    </section>
  );
}

const ToOneItem = observer(({ rule, documentId, locale, readOnly, onRemove }: {
  rule: RelationRule; documentId: string; locale: string | null; readOnly: boolean; onRemove: () => void;
}) => {
  const db = useDb();
  const related = useOpenRelated();
  const where: Record<string, unknown> = { document_id: documentId, is_list_row: true };
  if (locale && rule.target_localized !== false) where.locale = locale;
  const { items, loadState, error } = useCollection<ContentRow>(entityOf(db, rule.target_entity).where(where));
  const row = items[0];
  const settled = loadState === "complete" || loadState === "partial" || Boolean(error);
  const title = row ? untitled(row[rule.target_title]) : !settled ? "…" : error ?? "This entry no longer exists";
  const onOpen = related && row ? () => related.open({ type: rule.target, documentId, locale }) : undefined;
  return <RelationItem title={title} status={row?.status} showStatus={rule.target_dp && Boolean(row)} readOnly={readOnly} onRemove={onRemove} onOpen={onOpen} />;
});

/* ---------------------------------------------------------------- to-many stored here: link rows */

/**
 * A to-many relation stored on this entry (article.categories): link rows of the form's
 * ComponentDraft (`draft`), under the entry row `parentId` (null while it is being created), in
 * `position` order. Save, Discard and the unsaved-changes guard are the form's; a refused write
 * shows its message under the field and on its row.
 */
export const StoringRelationField = observer(({ rule, entry, draft, parentId, readOnly, parentKey = ROOT }: {
  rule: RelationRule & { component: string; column: string; position_column: string };
  entry: RelationEntry; draft: ComponentDraft; parentId: string | null; readOnly: boolean;
  /** Chunk 03: the row the links hang from: the entry (ROOT) or a component row's key. */
  parentKey?: string;
}) => {
  useDraftVersion(draft);
  const source = useMemo(() => new LinkListSource(draft, rule, parentKey), [draft, rule, parentKey]);
  const [statuses, setStatuses] = useState<Record<string, unknown>>({});
  source.setStatuses(statuses);
  const lk = listKey(parentKey, rule.name);
  const keys = source.keys(lk);
  const error = source.error(lk);
  const docs = source.documentIds(lk);
  return (
    <section className="flex flex-col gap-1" aria-label={rule.label}>
      {parentId !== null ? <LinkRows rule={rule} draft={draft} parentId={parentId} parentKey={parentKey} /> : <NoLinkRows rule={rule} draft={draft} parentKey={parentKey} />}
      {rule.target_dp && docs.length > 0 && <TargetStatuses rule={rule} docs={docs} locale={entry.locale} onChange={setStatuses} />}
      <Label text={rule.label} count={source.isLoaded(lk) ? keys.length : undefined} />
      {!readOnly && (
        <RelationPicker rule={rule} locale={entry.locale} exclude={source.documentIds(lk)}
          onPick={(o) => source.add({ documentId: o.documentId, title: o.title, status: o.status })} />
      )}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <RelationList rule={rule} source={source} lk={lk} readOnly={readOnly} locale={entry.locale} />
      {readOnly && source.isLoaded(lk) && keys.length === 0 && <p className="text-sm text-neutral-500">No relations</p>}
    </section>
  );
});

/** Reads the entry's link rows (live, by position) into the form's draft. Renders nothing. */
const LinkRows = observer(({ rule, draft, parentId, parentKey }: {
  rule: RelationRule & { component: string; column: string }; draft: ComponentDraft; parentId: string; parentKey: string;
}) => {
  const db = useDb();
  // An entry's id is a number, a component row's text.
  const id = parentKey === ROOT ? Number(parentId) : parentId;
  const { items, loadState } = useCollection<RowModel>(entityOf(db, rule.entity).where({ [rule.column]: id }).sort("position", "asc"));
  const lk = listKey(parentKey, rule.name);
  const ready = loadState === "complete" || loadState === "partial";
  const sig = items.map((r) => `${r.id}@${String(r.position)}|${String(r[rule.title_column ?? ""] ?? "")}`).join(",");
  useEffect(() => {
    if (ready) draft.setLive(lk, rule.component, rule.entity, [...items]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, sig, lk]);
  return null;
});

/** An entry not created yet has no link rows. */
function NoLinkRows({ rule, draft, parentKey }: { rule: RelationRule & { component: string }; draft: ComponentDraft; parentKey: string }) {
  const lk = listKey(parentKey, rule.name);
  useEffect(() => { if (!draft.isLoaded(lk)) draft.setLive(lk, rule.component, rule.entity, []); }, [lk, draft, rule]);
  return null;
}

/** Which component a relation rule takes. */
export function RelationField(props: {
  rule: RelationRule; entry: RelationEntry; readOnly: boolean; relations: RelationDraft;
  value?: unknown; onChange?: (v: string | null) => void; error?: string | null;
  /** the form's component draft and the entry row's id, for a list stored here (article.categories) */
  draft?: ComponentDraft; parentId?: string | null;
}) {
  const { rule } = props;
  if (isStoringListRule(rule)) {
    if (!props.draft) return null;
    return <StoringRelationField rule={rule} entry={props.entry} draft={props.draft} parentId={props.parentId ?? null} readOnly={props.readOnly} />;
  }
  if (isInverseListRule(rule)) return <InverseRelationField rule={rule} entry={props.entry} relations={props.relations} readOnly={props.readOnly} />;
  if (!rule.to_many) {
    return <ToOneRelationField rule={rule} entry={props.entry} value={props.value} onChange={props.onChange ?? (() => undefined)} readOnly={props.readOnly || !props.onChange} error={props.error} />;
  }
  return null;
}

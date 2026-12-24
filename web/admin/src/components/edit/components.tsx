import { Accordion } from "@ark-ui/react/accordion";
import { observer, useCollection } from "@vantage-ui/client/react";
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, Plus, PlusCircle, Trash2 } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { entityOf, useDb } from "../../db";
import { ComponentDraft, ROOT, isComponentRule, listKey, type ComponentRule, type RowModel } from "./componentDraft";
import { FieldFor } from "./form";
import { FieldPlaceholder, type FieldRule } from "./fields";
import { useFieldRules } from "./hooks";
import { MediaListArea, isMediaListRule } from "../media/field";

/*
 * Component fields in the edit form (agents/chunks/04-components/notes/web-form.md):
 * `ComponentField` (single), `RepeatableField` (a list: accordion, drag, keyboard reorder,
 * move up/down on narrow screens), `ComponentFields` (a component's own fields, recursing into
 * its nested components). The form state is a `ComponentDraft`; nothing is written before Save.
 */

type Ctx = { draft: ComponentDraft; readOnly: boolean; live: boolean };
const DraftContext = createContext<Ctx | null>(null);

/**
 * The draft every component field below reads and writes. `live`: lists load from the API
 * (the edit view); without it they show what the draft was given (the gallery).
 */
export function ComponentsProvider({ draft, readOnly = false, live = true, children }: {
  draft: ComponentDraft; readOnly?: boolean; live?: boolean; children: ReactNode;
}) {
  return <DraftContext.Provider value={{ draft, readOnly, live }}>{children}</DraftContext.Provider>;
}

export function useCtx(): Ctx {
  const c = useContext(DraftContext);
  if (!c) throw new Error("component fields need a ComponentsProvider");
  // Re-render on every change of the draft.
  useSyncExternalStore(c.draft.subscribe, c.draft.getVersion);
  return c;
}

/** Re-renders the caller when the draft changes (for Save's enabled state). */
export const useDraftVersion = (draft: ComponentDraft) => useSyncExternalStore(draft.subscribe, draft.getVersion);

/** Fields that wait for a later chunk, in their place inside a component. */
const WAITING: Record<string, { name: string; label: string; kind: "relation" | "media"; after: string | null }[]> = {
  navbar: [{ name: "logo", label: "Logo", kind: "relation", after: "left_navbar_items" }],
  footer: [{ name: "logo", label: "Logo", kind: "relation", after: null }],
  // Chunk 08: media fields are real fields now (seo.meta_image_id, person.image_id,
  // social_icon_link.image_id), described by the server like any other.
  // Inside dynamic-zone blocks (chunk 05): relations wait for 03, media for 08.
  brands_block: [{ name: "logos", label: "Logos", kind: "relation", after: "sub_heading" }],
  social_media_card: [{ name: "logos", label: "Logos", kind: "relation", after: "span" }],
  faq_block: [{ name: "faqs", label: "FAQs", kind: "relation", after: "sub_heading" }],
  pricing_block: [{ name: "plans", label: "Plans", kind: "relation", after: "sub_heading" }],
  related_articles_block: [{ name: "articles", label: "Articles", kind: "relation", after: "sub_heading" }],
  related_products_block: [{ name: "products", label: "Products", kind: "relation", after: "sub_heading" }],
  testimonials_block: [{ name: "testimonials", label: "Testimonials", kind: "relation", after: "sub_heading" }],
};

const span = (n: number) => ({ "--span": `span ${n} / span ${n}` }) as CSSProperties;
const cellCls = "col-span-12 min-w-0 @lg:[grid-column:var(--span)]";

/* ---------------------------------------------------------------- one field of the entry or a component */

/**
 * A component field: single or repeatable. `parentKey` is the row it hangs from (ROOT for the
 * entry); `parentId` its id once saved (null while the parent is new: nothing to load yet).
 */
export function ComponentArea({ rule, parentKey, parentId }: { rule: ComponentRule; parentKey: string; parentId: string | null }) {
  const { live } = useCtx();
  // Load the component's own rules with the list, so Add has its defaults.
  useFieldRules(rule.component);
  const loadable = live && parentId !== null;
  const body = rule.single
    ? <ComponentField rule={rule} parentKey={parentKey} loadable={loadable} />
    : <RepeatableField rule={rule} parentKey={parentKey} loadable={loadable} />;
  return (
    <>
      {live && parentId !== null && <LiveRows rule={rule} parentKey={parentKey} parentId={parentId} />}
      {body}
    </>
  );
}

/** Reads one list from the API (live, sorted by position) into the draft. Renders nothing. */
export const LiveRows = observer(({ rule, parentKey, parentId }: { rule: ComponentRule; parentKey: string; parentId: string }) => {
  const db = useDb();
  const { draft } = useCtx();
  const id = parentKey === ROOT ? Number(parentId) : parentId;
  const { items, loadState } = useCollection<RowModel>(entityOf(db, rule.entity).where({ [rule.column]: id }).sort("position", "asc"));
  const lk = listKey(parentKey, rule.name);
  const ready = loadState === "complete" || loadState === "partial";
  const sig = items.map((r) => `${r.id}@${String(r.position)}`).join(",");
  useEffect(() => {
    if (ready) draft.setLive(lk, rule.component, rule.entity, [...items]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, sig, lk]);
  return null;
});

function Label({ text, count, required }: { text: string; count?: number; required?: boolean }) {
  return (
    <span className="text-xs font-semibold text-neutral-800">
      {text}{count !== undefined && ` (${count})`}
      {required && <span className="ml-1 text-red-600" aria-hidden>*</span>}
    </span>
  );
}

function EmptyAdd({ onAdd, disabled }: { onAdd: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onAdd}
      disabled={disabled}
      className="flex w-full flex-col items-center gap-2 rounded border border-neutral-150 bg-neutral-100 px-4 py-6 text-sm text-neutral-600 enabled:hover:border-primary-200 enabled:hover:bg-primary-100 enabled:hover:text-primary-600 disabled:cursor-default"
    >
      <PlusCircle size={26} className="text-primary-600" aria-hidden />
      {disabled ? "No entry yet." : "No entry yet. Click to add one."}
    </button>
  );
}

function Loading() {
  return <div aria-label="Loading" className="h-20 animate-pulse rounded border border-neutral-150 bg-neutral-100" />;
}

/* ---------------------------------------------------------------- single */

/** A single component: "No entry yet. Click to add one." until set; then its fields and Remove. */
export const ComponentField = observer(({ rule, parentKey, loadable = false }: { rule: ComponentRule; parentKey: string; loadable?: boolean }) => {
  const { draft, readOnly } = useCtx();
  const lk = listKey(parentKey, rule.name);
  const key = draft.keys(lk)[0] ?? null;
  const loading = loadable && !draft.isLoaded(lk) && !key;
  const listError = draft.listError(lk);
  return (
    <section className="flex flex-col gap-1" aria-label={rule.label}>
      <div className="flex min-h-7 items-center justify-between gap-2">
        <Label text={rule.label} />
        {key && !readOnly && (
          <button
            type="button"
            aria-label="Remove"
            title="Remove"
            onClick={() => draft.remove(key)}
            className="flex h-7 w-7 items-center justify-center rounded border border-neutral-200 bg-neutral-0 text-neutral-600 hover:border-red-600 hover:text-red-600"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
      {listError && <p role="alert" className="text-xs text-red-600">{listError}</p>}
      {loading ? <Loading /> : key ? (
        <div className="rounded border border-neutral-150 p-4">
          <ComponentFields table={rule.component} rowKey={key} />
        </div>
      ) : (
        <EmptyAdd disabled={readOnly} onAdd={() => draft.add(parentKey, rule)} />
      )}
    </section>
  );
});

/* ---------------------------------------------------------------- repeatable */

const headerOf = (draft: ComponentDraft, rule: ComponentRule, key: string) => {
  const v = rule.main_field ? draft.value(key, rule.main_field) : null;
  return v === null || v === undefined ? "" : String(v);
};

/**
 * A repeatable component: "<Label> (<n>)", one accordion row per item (one open at a time),
 * Delete and a drag handle per row (pointer and keyboard), Move up / Move down below `md`,
 * "Add an entry" under the list.
 */
/**
 * Reordering a list: pointer drag (the handle starts it, a row takes the drop) and the keyboard
 * on the handle (Space or Enter grabs and drops, arrows move, Escape cancels), announced to
 * screen readers. Shared by repeatable components, dynamic zones and relation lists (chunk 03,
 * which hand in their own `move`).
 */
export function useReorder(draft: Pick<ComponentDraft, "move">, lk: string, keys: string[], name: (key: string) => string,
  readOnly: boolean, onGrab: () => void) {
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [grab, setGrab] = useState<{ key: string; from: number } | null>(null);
  const [announce, setAnnounce] = useState("");
  const handles = useRef(new Map<string, HTMLButtonElement | null>());

  // Keep the grabbed handle focused as it moves.
  useEffect(() => { if (grab) handles.current.get(grab.key)?.focus(); }, [grab, keys.join()]);

  const onHandleKey = (e: React.KeyboardEvent, key: string, index: number) => {
    if (readOnly) return;
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (!grab) {
        onGrab();
        setGrab({ key, from: index });
        setAnnounce(`${name(key)}, grabbed. Current position in list: ${index + 1}. Press up and down arrow to change position, Spacebar to drop, Escape to cancel.`);
      } else {
        setGrab(null);
        setAnnounce(`${name(key)}, dropped. Final position in list: ${index + 1}.`);
      }
    } else if (grab && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const to = e.key === "ArrowUp" ? index - 1 : index + 1;
      if (to < 0 || to >= keys.length) return;
      draft.move(lk, index, to);
      setAnnounce(`${name(key)}, moved. New position in list: ${to + 1}.`);
    } else if (grab && e.key === "Escape") {
      e.preventDefault();
      draft.move(lk, index, grab.from);
      setGrab(null);
      setAnnounce(`${name(key)}, dropped. Re-order cancelled.`);
    }
  };
  return { dragFrom, setDragFrom, over, setOver, grab, setGrab, announce, handles, onHandleKey };
}

export const RepeatableField = observer(({ rule, parentKey, loadable = false }: { rule: ComponentRule; parentKey: string; loadable?: boolean }) => {
  const { draft, readOnly } = useCtx();
  const lk = listKey(parentKey, rule.name);
  const keys = draft.keys(lk);
  const open = draft.open(lk);
  const loading = loadable && !draft.isLoaded(lk) && keys.length === 0;
  const listError = draft.listError(lk);
  const name = (k: string) => headerOf(draft, rule, k) || "Item";
  const { dragFrom, setDragFrom, over, setOver, grab, setGrab, announce, handles, onHandleKey } =
    useReorder(draft, lk, keys, name, readOnly, () => draft.setOpen(lk, null));

  return (
    <section className="flex flex-col gap-1" aria-label={rule.label}>
      <Label text={rule.label} count={keys.length} />
      <div aria-live="assertive" className="sr-only">{announce}</div>
      {listError && <p role="alert" className="text-xs text-red-600">{listError}</p>}
      {loading ? <Loading /> : keys.length === 0 ? (
        <EmptyAdd disabled={readOnly} onAdd={() => draft.add(parentKey, rule)} />
      ) : (
        <div className="overflow-hidden rounded border border-neutral-150">
          <Accordion.Root
            collapsible
            value={open && keys.includes(open) ? [open] : []}
            onValueChange={(d) => draft.setOpen(lk, d.value[0] ?? null)}
          >
            {keys.map((key, index) => {
              const header = headerOf(draft, rule, key);
              const bad = draft.hasError(key);
              const dropHere = dragFrom !== null && over === index && over !== dragFrom;
              return (
                <Accordion.Item
                  key={key}
                  value={key}
                  onDragOver={(e) => { if (dragFrom !== null) { e.preventDefault(); setOver(index); } }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragFrom !== null) draft.move(lk, dragFrom, index);
                    setDragFrom(null);
                    setOver(null);
                  }}
                  className={`border-b border-neutral-150 last:border-b-0 ${dropHere ? "border-t-2 border-t-primary-600" : ""} ${dragFrom === index ? "opacity-50" : ""} ${grab?.key === key ? "bg-primary-100" : ""}`}
                >
                  <div className={`flex items-center gap-2 px-3 py-2 ${bad ? "bg-red-50" : "bg-neutral-0"} data-[state=open]:bg-primary-100`}>
                    <Accordion.ItemTrigger className={`flex min-w-0 flex-1 items-center gap-2 text-left text-sm ${bad ? "text-red-700" : "text-neutral-800"}`}>
                      <Accordion.ItemIndicator className="shrink-0 text-neutral-500 transition-transform data-[state=open]:rotate-180">
                        <ChevronDown size={14} />
                      </Accordion.ItemIndicator>
                      <span className="truncate">{header || " "}</span>
                      {draft.isUnsaved(key) && <span className="shrink-0 rounded bg-neutral-100 px-1.5 text-[10px] font-semibold uppercase text-neutral-600">New</span>}
                    </Accordion.ItemTrigger>
                    {!readOnly && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button type="button" aria-label="Move up" title="Move up" disabled={index === 0}
                          onClick={() => draft.move(lk, index, index - 1)}
                          className="flex h-7 w-7 items-center justify-center rounded text-neutral-600 hover:bg-neutral-100 disabled:opacity-30 md:hidden">
                          <ArrowUp size={14} />
                        </button>
                        <button type="button" aria-label="Move down" title="Move down" disabled={index === keys.length - 1}
                          onClick={() => draft.move(lk, index, index + 1)}
                          className="flex h-7 w-7 items-center justify-center rounded text-neutral-600 hover:bg-neutral-100 disabled:opacity-30 md:hidden">
                          <ArrowDown size={14} />
                        </button>
                        <button type="button" aria-label="Delete" title="Delete" onClick={() => draft.remove(key)}
                          className="flex h-7 w-7 items-center justify-center rounded text-neutral-600 hover:bg-neutral-100 hover:text-red-600">
                          <Trash2 size={14} />
                        </button>
                        <button
                          type="button"
                          ref={(el) => { handles.current.set(key, el); }}
                          aria-label="Drag"
                          title="Drag"
                          aria-pressed={grab?.key === key}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", key);
                            draft.setOpen(lk, null);
                            setDragFrom(index);
                          }}
                          onDragEnd={() => { setDragFrom(null); setOver(null); }}
                          onKeyDown={(e) => onHandleKey(e, key, index)}
                          onBlur={() => { if (grab?.key === key) { setGrab(null); } }}
                          className="hidden h-7 w-7 cursor-grab items-center justify-center rounded text-neutral-600 hover:bg-neutral-100 md:flex"
                        >
                          <GripVertical size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                  <Accordion.ItemContent className="border-t border-neutral-150 bg-neutral-0 p-4">
                    <ComponentFields table={rule.component} rowKey={key} />
                  </Accordion.ItemContent>
                </Accordion.Item>
              );
            })}
          </Accordion.Root>
          {!readOnly && (
            <button
              type="button"
              onClick={() => draft.add(parentKey, rule)}
              className="flex w-full items-center justify-center gap-2 border-t border-neutral-150 bg-neutral-0 px-3 py-2.5 text-sm font-semibold text-primary-600 hover:bg-primary-100"
            >
              <Plus size={14} /> Add an entry
            </button>
          )}
        </div>
      )}
    </section>
  );
});

/* ---------------------------------------------------------------- a component's own fields */

/** A component's fields, in its layout, with nested components as their own fields. */
export const ComponentFields = observer(({ table, rowKey }: { table: string; rowKey: string }) => {
  const { draft, readOnly } = useCtx();
  const { rules, error } = useFieldRules(table);
  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  if (!rules) return <Loading />;
  const errs = draft.errorsOf(rowKey);
  const savedId = draft.isNew(rowKey) ? null : rowKey;

  // The cells: the fields, with the fields that wait for a later chunk in their place.
  const cells: ({ rule: FieldRule } | { waiting: (typeof WAITING)[string][number] })[] = [];
  const waiting = WAITING[table] ?? [];
  for (const w of waiting.filter((x) => x.after === null)) cells.push({ waiting: w });
  for (const r of rules) {
    cells.push({ rule: r });
    for (const w of waiting.filter((x) => x.after === r.name)) cells.push({ waiting: w });
  }

  return (
    <div className="@container flex flex-col gap-3">
      {errs[""] && <p role="alert" className="text-sm text-red-600">{errs[""]}</p>}
      <div className="grid grid-cols-12 gap-4">
        {cells.map((c) => {
          if ("waiting" in c) {
            return (
              <div key={c.waiting.name} style={span(6)} className={cellCls}>
                <FieldPlaceholder label={c.waiting.label} kind={c.waiting.kind} />
              </div>
            );
          }
          const r = c.rule;
          if (isComponentRule(r)) {
            return (
              <div key={r.name} className="col-span-12 min-w-0">
                <ComponentArea rule={r} parentKey={rowKey} parentId={savedId} />
              </div>
            );
          }
          if (isMediaListRule(r)) {
            return (
              <div key={r.name} className="col-span-12 min-w-0">
                <MediaListArea rule={r} parentKey={rowKey} parentId={savedId} />
              </div>
            );
          }
          const wide = r.kind === "text" || r.kind === "json" || r.kind === "blocks";
          return (
            <div key={r.name} style={span(wide ? 12 : 6)} className={cellCls}>
              <FieldFor
                rule={r}
                value={draft.value(rowKey, r.name)}
                onChange={(v) => draft.set(rowKey, r.name, v)}
                error={errs[r.name]}
                disabled={readOnly}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
});

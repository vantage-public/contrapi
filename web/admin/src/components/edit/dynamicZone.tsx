import { Accordion } from "@ark-ui/react/accordion";
import { Collapsible } from "@ark-ui/react/collapsible";
import { Menu } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { observer, useCollection } from "@vantage-ui/client/react";
import {
  ArrowDown, ArrowUp, BookOpen, ChevronDown, ChevronRight, CircleHelp, Ellipsis, GripVertical, Layers, LayoutTemplate, List,
  MousePointerClick, PlusCircle, Puzzle, Rocket, ShoppingCart, Smile, Trash2, X, type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { entityOf, useDb } from "../../db";
import { listKey, type ComponentDraft, type RowModel, type ZoneRule } from "./componentDraft";
import { ComponentFields, useCtx, useReorder } from "./components";
import type { ZoneComponent } from "./fields";
import { useFieldRules } from "./hooks";

/*
 * The dynamic zone in the edit form (agents/chunks/05-dynamic-zones/notes/web-zone.md):
 * `DynamicZoneField` (the "Dynamic zone (n)" pill, the blocks, the add button and picker),
 * `BlockItem` (one block: collapsible, its header, delete, drag, move, "More actions" with add
 * above / below; its body is 04's ComponentFields for the block's component) and `BlockPicker`.
 * Nothing is written until Save; the zone is a list of the ComponentDraft like a repeatable
 * component's, whose rows are blocks (componentDraft.ts).
 */

const ICONS: Record<string, LucideIcon> = {
  LayoutTemplate, MousePointerClick, List, CircleHelp, ShoppingCart, Rocket, Smile, Layers, BookOpen,
};
const iconOf = (name: string | undefined): LucideIcon => (name && ICONS[name]) || Puzzle;

/** The heading a block shows: its content's main field (" - <heading>" after the name). */
function blockHeading(draft: ComponentDraft, key: string, c: ZoneComponent | undefined): string {
  const ck = draft.blockContentKey(key);
  const v = ck && c?.main_field ? draft.value(ck, c.main_field) : null;
  return v === null || v === undefined ? "" : String(v).trim();
}

/* ---------------------------------------------------------------- reading */

/** The zone's blocks (one read), then each component's rows for them (one read per type present). */
const ZoneLive = observer(({ rule, parentKey, parentId }: { rule: ZoneRule; parentKey: string; parentId: string }) => {
  const db = useDb();
  const { draft } = useCtx();
  const lk = listKey(parentKey, rule.name);
  const { items, loadState } = useCollection<RowModel>(
    entityOf(db, rule.entity).where({ [rule.column]: Number(parentId) }).sort("position", "asc"),
  );
  const ready = loadState === "complete" || loadState === "partial";
  const sig = items.map((r) => `${r.id}@${String(r.position)}`).join(",");
  useEffect(() => {
    if (ready) draft.setLive(lk, "block", rule.entity, [...items]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, sig, lk]);
  // Block ids per component type, for the batch reads.
  const byType = new Map<string, string[]>();
  for (const b of items) {
    const c = String(b.component ?? "");
    byType.set(c, [...(byType.get(c) ?? []), b.id]);
  }
  return (
    <>
      {rule.components.filter((c) => byType.has(c.key)).map((c) => (
        <ZoneContents key={c.key} component={c} ids={byType.get(c.key)!} />
      ))}
    </>
  );
});

/** One component type's content rows for the zone's blocks of that type: `where({ block_id: [...] })`. */
const ZoneContents = observer(({ component, ids }: { component: ZoneComponent; ids: string[] }) => {
  const db = useDb();
  const { draft } = useCtx();
  const sorted = useMemo(() => [...ids].sort(), [ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const { items, loadState } = useCollection<RowModel>(entityOf(db, component.entity).where({ block_id: sorted }));
  const ready = loadState === "complete" || loadState === "partial";
  const sig = items.map((r) => `${r.id}@${String(r.block_id)}`).join(",");
  useEffect(() => {
    if (!ready) return;
    for (const id of sorted) {
      draft.setLive(listKey(id, component.key), component.key, component.entity, items.filter((r) => r.block_id === id));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, sig, sorted.join()]);
  return null;
});

/* ---------------------------------------------------------------- the zone */

/**
 * A type's dynamic zone. `parentId` is the entry's id once saved (null while creating: nothing
 * to load). New blocks open and scroll into view; a block with an error opens.
 */
export const DynamicZoneField = observer(({ rule, parentKey, parentId, initialOpen = [] }: {
  rule: ZoneRule; parentKey: string; parentId: string | null; initialOpen?: string[];
}) => {
  const { draft, readOnly, live } = useCtx();
  draft.registerZone(rule);
  const lk = listKey(parentKey, rule.name);
  const keys = draft.keys(lk);
  const loading = live && parentId !== null && !draft.isLoaded(lk) && keys.length === 0;
  const listError = draft.listError(lk);
  const [open, setOpen] = useState<Set<string>>(() => new Set(initialOpen));
  const [picking, setPicking] = useState(false);
  const [scrollTo, setScrollTo] = useState<string | null>(null);
  const items = useRef(new Map<string, HTMLLIElement | null>());
  const byKey = useMemo(() => new Map(rule.components.map((c) => [c.key, c])), [rule.components]);
  const name = (k: string) => byKey.get(draft.blockComponent(k) ?? "")?.label ?? "Block";
  const { dragFrom, setDragFrom, over, setOver, grab, setGrab, announce, handles, onHandleKey } =
    useReorder(draft, lk, keys, name, readOnly, () => undefined);

  // A block Save just created keeps its open state under its new id.
  const openKeys = new Set([...open].map((k) => draft.currentKey(k)));
  useEffect(() => {
    if (!scrollTo) return;
    items.current.get(scrollTo)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    setScrollTo(null);
  }, [scrollTo]);

  const add = (component: string, at?: number) => {
    const key = draft.addBlock(parentKey, rule, component, at);
    setOpen((o) => new Set(o).add(key));
    setPicking(false);
    setScrollTo(key);
  };
  const setBlockOpen = (key: string, v: boolean) =>
    setOpen((o) => { const n = new Set(o); if (v) n.add(key); else n.delete(key); return n; });

  return (
    <section className="flex flex-col gap-2" aria-label={rule.label}>
      {live && parentId !== null && <ZoneLive rule={rule} parentKey={parentKey} parentId={parentId} />}
      <div aria-live="assertive" className="sr-only">{announce}</div>
      {keys.length > 0 && (
        <div className="flex justify-center">
          <span className="rounded-full border border-neutral-200 bg-neutral-0 px-3 py-0.5 text-xs font-semibold text-neutral-800">
            {rule.label} ({keys.length})
          </span>
        </div>
      )}
      {listError && <p role="alert" className="text-xs text-red-600">{listError}</p>}
      {loading ? (
        <div aria-label="Loading" className="h-24 animate-pulse rounded border border-neutral-150 bg-neutral-100" />
      ) : keys.length > 0 && (
        <ol className="relative flex flex-col gap-3 before:absolute before:top-3 before:bottom-3 before:left-[0.95rem] before:w-px before:bg-neutral-200" aria-label={`${rule.label} blocks`}>
          {keys.map((key, index) => (
            <li
              key={key}
              ref={(el) => { items.current.set(key, el); }}
              onDragOver={(e) => { if (dragFrom !== null) { e.preventDefault(); setOver(index); } }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragFrom !== null) draft.move(lk, dragFrom, index);
                setDragFrom(null);
                setOver(null);
              }}
              className={`relative flex gap-2 ${dragFrom === index ? "opacity-50" : ""}`}
            >
              <span aria-hidden className="z-10 mt-2 flex h-6 w-8 shrink-0 items-center justify-center rounded-full border border-neutral-200 bg-neutral-0 text-[11px] font-semibold text-neutral-600">
                {index + 1}
              </span>
              <div className={`min-w-0 flex-1 ${dragFrom !== null && over === index && over !== dragFrom ? "rounded border-t-2 border-t-primary-600" : ""}`}>
                <BlockItem
                  zone={rule}
                  blockKey={key}
                  index={index}
                  count={keys.length}
                  open={openKeys.has(key) || draft.hasErrorUnder(key)}
                  onOpenChange={(v) => setBlockOpen(key, v)}
                  grabbed={grab?.key === key}
                  handleRef={(el) => { handles.current.set(key, el); }}
                  onHandleKey={(e) => onHandleKey(e, key, index)}
                  onHandleBlur={() => { if (grab?.key === key) setGrab(null); }}
                  onDragStart={() => { setBlockOpen(key, false); setDragFrom(index); }}
                  onDragEnd={() => { setDragFrom(null); setOver(null); }}
                  onAdd={(component, at) => add(component, at)}
                  onMove={(to) => draft.move(lk, index, to)}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
      {!readOnly && (
        <div className="flex flex-col items-center gap-3 pt-1">
          <AddBlockButton open={picking} onClick={() => setPicking((p) => !p)} label={`Add a component to ${rule.label}`} />
          {picking && <BlockPicker components={rule.components} onPick={(c) => add(c)} />}
        </div>
      )}
    </section>
  );
});

export function AddBlockButton({ open, onClick, label }: { open: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      className="flex items-center gap-2 rounded-full border border-neutral-200 bg-neutral-0 px-4 py-2 text-sm font-semibold text-neutral-800 hover:border-primary-200 hover:bg-primary-100 hover:text-primary-600"
    >
      {open ? <X size={16} className="text-neutral-600" aria-hidden /> : <PlusCircle size={16} className="text-primary-600" aria-hidden />}
      {open ? "Close" : label}
    </button>
  );
}

/* ---------------------------------------------------------------- the picker */

/** "Pick one component": the zone's allowed components by category, as cards. Arrows move, Enter adds. */
export function BlockPicker({ components, onPick, autoFocus = true }: { components: ZoneComponent[]; onPick: (key: string) => void; autoFocus?: boolean }) {
  const categories = [...new Set(components.map((c) => c.category))];
  const grid = useRef<HTMLDivElement | null>(null);
  // Opened from the add button: the first card takes the focus, so arrows and Enter work at once.
  const root = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!autoFocus) return;
    root.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    grid.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  }, [autoFocus]);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const cards = [...(e.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-card]"))];
    const i = cards.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const cols = getComputedStyle(e.currentTarget).gridTemplateColumns.split(" ").length || 1;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    cards[Math.max(0, Math.min(cards.length - 1, i + step))]?.focus();
  };
  return (
    <div ref={root} className="w-full rounded border border-neutral-150 bg-neutral-0 p-4 shadow-sm">
      <h3 className="mb-3 text-center text-sm font-semibold text-neutral-800">Pick one component</h3>
      <Accordion.Root multiple defaultValue={categories}>
        {categories.map((cat) => (
          <Accordion.Item key={cat} value={cat} className="rounded border border-neutral-150">
            <Accordion.ItemTrigger className="flex w-full items-center justify-between bg-neutral-100 px-3 py-2 text-left text-sm font-semibold text-neutral-800">
              {cat}
              <Accordion.ItemIndicator className="text-neutral-500 transition-transform data-[state=open]:rotate-180">
                <ChevronDown size={14} />
              </Accordion.ItemIndicator>
            </Accordion.ItemTrigger>
            <Accordion.ItemContent>
              <div ref={grid} role="group" aria-label={cat} onKeyDown={onKey} className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2 p-3">
                {components.filter((c) => c.category === cat).map((c) => {
                  const Icon = iconOf(c.icon);
                  return (
                    <button
                      key={c.key}
                      type="button"
                      data-card
                      onClick={() => onPick(c.key)}
                      className="flex flex-col items-center gap-2 rounded border border-neutral-150 bg-neutral-0 px-2 py-3 text-center text-xs font-semibold text-neutral-800 hover:border-primary-200 hover:bg-primary-100 hover:text-primary-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-600"
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-100 text-primary-600"><Icon size={16} aria-hidden /></span>
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </Accordion.ItemContent>
          </Accordion.Item>
        ))}
      </Accordion.Root>
    </div>
  );
}

/* ---------------------------------------------------------------- one block */

type BlockItemProps = {
  zone: ZoneRule;
  blockKey: string;
  index: number;
  count: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grabbed?: boolean;
  handleRef?: (el: HTMLButtonElement | null) => void;
  onHandleKey?: (e: KeyboardEvent) => void;
  onHandleBlur?: () => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onAdd: (component: string, at: number) => void;
  onMove: (to: number) => void;
};

/**
 * A block: header = icon, name and " - heading"; Delete, Drag, Move up / down (narrow screens)
 * and More actions (add a component above or below). Open, its component's fields.
 */
export const BlockItem = observer((p: BlockItemProps) => {
  const { draft, readOnly } = useCtx();
  const { zone, blockKey: key, index, count } = p;
  const component = draft.blockComponent(key);
  const info = zone.components.find((c) => c.key === component);
  const label = info?.label ?? "Unknown component";
  const Icon = iconOf(info?.icon);
  const heading = blockHeading(draft, key, info);
  const bad = draft.hasErrorUnder(key);
  const ownError = draft.errorsOf(key)[""];
  const contentRule = draft.blockContentRule(component);
  const contentLk = contentRule ? listKey(key, contentRule.name) : null;
  const contentKey = draft.blockContentKey(key);
  const contentLoaded = contentLk ? draft.isLoaded(contentLk) : false;
  // Rules of the content's component, loaded with the block (they give its defaults).
  useFieldRules(component ?? "");
  // A saved block whose content row is missing reads as that component with empty fields.
  useEffect(() => { if (!readOnly && contentLoaded && !contentKey) draft.ensureContent(key); }, [readOnly, contentLoaded, contentKey, key, draft]);
  const move = p.onMove;
  const btn = "flex h-7 w-7 items-center justify-center rounded text-neutral-600 hover:bg-neutral-100";
  const item = "flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm data-[highlighted]:bg-primary-100";

  return (
    <Collapsible.Root open={p.open} onOpenChange={(d) => p.onOpenChange(d.open)} lazyMount unmountOnExit
      className={`overflow-hidden rounded border bg-neutral-0 shadow-sm ${bad ? "border-red-600" : "border-neutral-150"} ${p.grabbed ? "ring-2 ring-primary-600" : ""}`}>
      <div className={`flex items-center gap-2 px-3 py-2 ${bad ? "bg-red-50" : p.open ? "bg-primary-100" : "bg-neutral-0"}`}>
        <Collapsible.Trigger className={`flex min-w-0 flex-1 items-center gap-2 text-left text-sm ${bad ? "text-red-700" : "text-neutral-800"}`}>
          <ChevronRight size={14} aria-hidden className={`shrink-0 text-neutral-500 transition-transform ${p.open ? "rotate-90" : ""}`} />
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${bad ? "bg-red-100 text-red-700" : "bg-primary-100 text-primary-600"}`}><Icon size={13} aria-hidden /></span>
          <span className="truncate">
            <span className="font-semibold">{label}</span>
            {heading && <span className="text-neutral-600"> - {heading}</span>}
          </span>
          {draft.isUnsaved(key) && <span className="shrink-0 rounded bg-neutral-100 px-1.5 text-[10px] font-semibold uppercase text-neutral-600">New</span>}
        </Collapsible.Trigger>
        {!readOnly && (
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" aria-label="Move up" title="Move up" disabled={index === 0} onClick={() => move(index - 1)} className={`${btn} disabled:opacity-30 md:hidden`}>
              <ArrowUp size={14} />
            </button>
            <button type="button" aria-label="Move down" title="Move down" disabled={index === count - 1} onClick={() => move(index + 1)} className={`${btn} disabled:opacity-30 md:hidden`}>
              <ArrowDown size={14} />
            </button>
            <button type="button" aria-label={`Delete ${label}`} title={`Delete ${label}`} onClick={() => draft.remove(key)} className={`${btn} hover:text-red-600`}>
              <Trash2 size={14} />
            </button>
            <button
              type="button"
              ref={p.handleRef}
              aria-label="Drag"
              title="Drag"
              aria-pressed={p.grabbed ?? false}
              draggable
              onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", key); p.onDragStart?.(); }}
              onDragEnd={p.onDragEnd}
              onKeyDown={p.onHandleKey}
              onBlur={p.onHandleBlur}
              className={`${btn} hidden cursor-grab md:flex`}
            >
              <GripVertical size={14} />
            </button>
            <Menu.Root positioning={{ placement: "bottom-end" }}>
              <Menu.Trigger aria-label="More actions" title="More actions" className={btn}>
                <Ellipsis size={14} />
              </Menu.Trigger>
              <Portal>
                <Menu.Positioner>
                  <Menu.Content className="z-50 min-w-52 rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
                    {(["above", "below"] as const).map((where) => (
                      <Menu.Root key={where} positioning={{ placement: "left-start", gutter: 2 }}
                        onSelect={(d) => p.onAdd(d.value, where === "above" ? index : index + 1)}>
                        <Menu.TriggerItem className={`${item} justify-between`}>
                          Add component {where} <ChevronRight size={14} aria-hidden />
                        </Menu.TriggerItem>
                        <Portal>
                          <Menu.Positioner>
                            <Menu.Content className="z-50 min-w-52 rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
                              {[...new Set(zone.components.map((c) => c.category))].map((cat) => (
                                <Menu.ItemGroup key={cat}>
                                  <Menu.ItemGroupLabel className="px-3 py-1 text-[11px] font-semibold uppercase text-neutral-500">{cat}</Menu.ItemGroupLabel>
                                  {zone.components.filter((c) => c.category === cat).map((c) => {
                                    const CIcon = iconOf(c.icon);
                                    return <Menu.Item key={c.key} value={c.key} className={item}><CIcon size={14} aria-hidden /> {c.label}</Menu.Item>;
                                  })}
                                </Menu.ItemGroup>
                              ))}
                            </Menu.Content>
                          </Menu.Positioner>
                        </Portal>
                      </Menu.Root>
                    ))}
                  </Menu.Content>
                </Menu.Positioner>
              </Portal>
            </Menu.Root>
          </div>
        )}
      </div>
      <Collapsible.Content className="border-t border-neutral-150 p-4">
        {ownError && <p role="alert" className="mb-3 text-sm text-red-600">{ownError}</p>}
        {!component || !info ? (
          <p className="text-sm text-neutral-600">Unknown component</p>
        ) : contentKey ? (
          <ComponentFields table={component} rowKey={contentKey} />
        ) : (
          <div aria-label="Loading" className="h-16 animate-pulse rounded border border-neutral-150 bg-neutral-100" />
        )}
      </Collapsible.Content>
    </Collapsible.Root>
  );
});

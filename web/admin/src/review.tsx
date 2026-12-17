import { Select, createListCollection } from "@ark-ui/react/select";
import { Menu } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { Check, ChevronDown, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { observer, useCollection } from "@vantage-ui/client/react";
import { useDb } from "./db";
import { relativeDate, fullDate } from "./format";
import { Tip } from "./components/ui";
import { showToast } from "./components/Toaster";

/*
 * Review workflows on the web (chunk 12): which types have a workflow and its stages (the
 * read-only `review_workflow_types` and `review_stages` entities, loaded once and live), the
 * stage badge, the edit view's Review Workflows panel, the assignee picker and the queue's
 * "Move to…" menu. What this person may do comes from the server (review_options,
 * assignee_options); every move and assignment is checked there again (move_stage, assign_entry).
 * Spec: agents/chunks/12-review-workflows/notes/entry-stage-and-assignee.md, lists-home-queue.md,
 * mockups/edit-view-review-panel.html (approved). Every state with sample data: pages/ReviewGallery.tsx.
 */

export type ReviewType = { workflowId: string; workflowName: string; requiredStageId: string | null };
export type Stage = { id: string; name: string; color: string; position: number };

/** The types in a review workflow, by type key. */
export function useReviewTypes(): Record<string, ReviewType> {
  const db = useDb();
  const { items } = useCollection(db.review_workflow_types.all);
  const out: Record<string, ReviewType> = {};
  for (const r of items) {
    if (r.workflow_id === null) continue;
    out[r.id] = {
      workflowId: String(r.workflow_id),
      workflowName: r["workflow.name"] ?? "",
      requiredStageId: r["workflow.required_stage_id"] === null ? null : String(r["workflow.required_stage_id"]),
    };
  }
  return out;
}

/** Every stage of every workflow, by workflow id, in order (one live read of a few rows). */
export function useStages(): Record<string, Stage[]> {
  const db = useDb();
  // The instant entity's own collection (served in its default order, by position): no second read.
  const { items } = useCollection(db.review_stages.all);
  const out: Record<string, Stage[]> = {};
  for (const s of items) {
    const w = String(s.workflow_id ?? "");
    (out[w] ??= []).push({ id: String(s.id), name: s.name ?? "", color: s.color ?? "#8E8EA9", position: s.position ?? 0 });
  }
  return out;
}

/** The list's review filters for a type (its workflow's stages), or null without a workflow. */
export function useReviewFilterInfo(typeKey: string): { stages: Stage[] } | null {
  const rt = useReviewTypes()[typeKey];
  const stages = useStages();
  return rt ? { stages: stages[rt.workflowId] ?? [] } : null;
}

/** "Articles and Pages": the types with a required stage, for the queue's rule line. */
export function joinLabels(labels: string[]) {
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

export function StageDot({ color }: { color: string | null | undefined }) {
  return <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color ?? "#8E8EA9" }} />;
}

/** A stage as lists show it: a dot in its colour and its name ("–" when there is none). */
export function StageLabel({ name, color }: { name: string | null | undefined; color: string | null | undefined }) {
  if (!name) return <span className="text-neutral-500">–</span>;
  return (
    <span className="inline-flex max-w-full items-center gap-1.5">
      <StageDot color={color} />
      <span className="truncate">{name}</span>
    </span>
  );
}

/** "In Ready to review since 2 days · moved by Arthur Author" (nothing when never moved). */
export function sinceLine(stage: string | null | undefined, at: string | null | undefined, by: string | null | undefined) {
  if (!at) return null;
  const when = relativeDate(at);
  return `In ${stage ?? "this stage"} since ${when.replace(/ ago$/, "")}${by ? ` · moved by ${by}` : ""}`;
}

/* ---------- review_options ---------- */

export type ReviewOptions = {
  has_workflow: boolean;
  workflow_name?: string | null;
  stage_id?: number | null;
  stage_name?: string | null;
  stage_color?: string | null;
  allowed_stage_ids: number[];
  hint?: string | null;
  required_stage_name?: string | null;
  ready_to_publish: boolean;
  assignee_id?: string | null;
  assignee_name?: string | null;
  may_assign: boolean;
  stage_changed_at?: string | null;
  stage_changed_by_name?: string | null;
};

/**
 * The panel's options for one entry, from the server; asked again when `watch` changes (the
 * entry's stage or assignee changed, by this person or anyone else: the list columns are live)
 * and after a move or an assignment (`reload`). `args` null: no workflow, nothing asked.
 */
export function useReviewOptions(args: { type: string; document_id: string; locale?: string } | null, watch: string) {
  const db = useDb();
  const [state, setState] = useState<{ key: string; opts: ReviewOptions | null; error: string | null }>({ key: "", opts: null, error: null });
  const [tick, setTick] = useState(0);
  const key = args ? `${args.type}|${args.document_id}|${args.locale ?? ""}` : "";
  useEffect(() => {
    if (!args) return;
    let live = true;
    void db.run.review_options.start(args).done.then((o) => {
      if (!live) return;
      if (!o.ok) setState({ key, opts: null, error: o.error.message });
      else setState({ key, opts: o.value as ReviewOptions, error: null });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, key, watch, tick]);
  const current = state.key === key ? state : { opts: null, error: null };
  return { opts: current.opts, error: current.error, reload: () => setTick((n) => n + 1) };
}

/* ---------- the stage select ---------- */

type StageItem = { value: string; label: string; color: string; disabled: boolean; current: boolean };

/** Review stage: the current stage and the ones this person may move to; the rest aren't offered. */
export function StageSelect({ stages, currentId, allowed, disabled, onPick, label = "Review stage" }: {
  stages: Stage[]; currentId: string | null; allowed: string[]; disabled: boolean; onPick: (id: string) => void; label?: string;
}) {
  const items: StageItem[] = stages
    .filter((s) => s.id === currentId || allowed.includes(s.id))
    .map((s) => ({ value: s.id, label: s.name, color: s.color, disabled: s.id === currentId, current: s.id === currentId }));
  const collection = createListCollection({ items });
  const cur = stages.find((s) => s.id === currentId);
  return (
    <Select.Root collection={collection} disabled={disabled} value={currentId ? [currentId] : []}
      onValueChange={(d) => { const v = d.value[0]; if (v && v !== currentId) onPick(v); }} positioning={{ sameWidth: true }}>
      <Select.Control>
        <Select.Trigger aria-label={label}
          className="flex w-full items-center gap-2 rounded border border-neutral-200 bg-neutral-0 px-3 py-1.5 text-left text-neutral-800 hover:border-neutral-500 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500 disabled:hover:border-neutral-200">
          {cur ? <StageDot color={cur.color} /> : null}
          <span className="flex-1 truncate">{cur?.name ?? "…"}</span>
          <Select.Indicator><ChevronDown size={14} className="text-neutral-500" /></Select.Indicator>
        </Select.Trigger>
      </Select.Control>
      <Portal>
        <Select.Positioner>
          <Select.Content className="z-[60] rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
            {items.map((o) => (
              <Select.Item key={o.value} item={o}
                className="flex cursor-pointer items-center gap-2 px-3 py-1.5 data-[highlighted]:bg-primary-100 data-[disabled]:cursor-default data-[disabled]:text-neutral-500">
                <StageDot color={o.color} />
                <Select.ItemText className="flex-1">{o.label}{o.current ? " (current)" : ""}</Select.ItemText>
                <Select.ItemIndicator><Check size={14} className="text-primary-600" /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Positioner>
      </Portal>
      <Select.HiddenSelect />
    </Select.Root>
  );
}

/* ---------- the assignee picker ---------- */

/** `id` and `roles` come only when this person may assign on the entry (or, without an entry,
 *  is a Super Admin, editor or reviewer); otherwise assignee_options gives names only. */
export type PersonOption = { id?: string; name: string; roles?: string };

/**
 * Assignee: a combobox over assignee_options (the server searches as the person types: active
 * people who may open the entry, at most 20), the current person shown, "Clear assignee".
 * `entry` empty: every active person with a role (the list's filter), for Super Admins, editors
 * and reviewers; anyone else is refused, and with `meFirst` the picker then offers only "Me".
 */
export function AssigneePicker({ entry, value, valueName, disabled, onPick, label = "Assignee", placeholder = "Unassigned", meFirst }: {
  entry: { type?: string; document_id?: string; locale?: string } | null;
  value: string | null; valueName: string | null; disabled: boolean; onPick: (id: string | null, name: string | null) => void;
  label?: string; placeholder?: string; meFirst?: { id: string; name: string } | null;
}) {
  const db = useDb();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [people, setPeople] = useState<PersonOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const listId = useRef(`assignee-${Math.random().toString(36).slice(2)}`).current;
  useEffect(() => {
    if (!open) return;
    let live = true;
    const h = setTimeout(() => {
      void db.run.assignee_options.start({ ...(entry ?? {}), search: text }).done.then((o) => {
        if (!live) return;
        if (!o.ok) {
          // The list's filter for someone who may not list the staff: only "Me" is offered.
          setError(!entry && meFirst ? null : o.error.message); setPeople([]); return;
        }
        setError(null);
        // Names without ids can't be picked (the caller may not assign on this entry).
        setPeople(((o.value as { people?: PersonOption[] }).people ?? []).filter((p) => p.id));
        setHi(0);
      });
    }, text ? 200 : 0);
    return () => { live = false; clearTimeout(h); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, open, text, entry?.type, entry?.document_id, entry?.locale]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) { setOpen(false); setText(""); } };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  let list = people ?? [];
  if (meFirst && !text) list = [{ id: meFirst.id, name: `Me (${meFirst.name})`, roles: "" }, ...list.filter((p) => p.id !== meFirst.id)];
  function pick(p: PersonOption) {
    if (!p.id) return;
    setOpen(false);
    setText("");
    onPick(p.id, p.name.replace(/^Me \((.*)\)$/, "$1"));
  }
  function key(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((i) => Math.min(i + 1, list.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && open && list[hi]) { e.preventDefault(); pick(list[hi]!); }
    else if (e.key === "Escape") { setOpen(false); setText(""); }
  }
  return (
    <div ref={box} className="relative">
      <div className={`flex items-center gap-1 rounded border px-2 ${disabled ? "border-neutral-200 bg-neutral-100" : "border-neutral-200 bg-neutral-0 focus-within:border-primary-600 hover:border-neutral-500"}`}>
        <input role="combobox" aria-label={label} aria-expanded={open} aria-controls={listId} aria-autocomplete="list" disabled={disabled}
          value={open ? text : valueName ?? ""} placeholder={valueName ?? placeholder}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={(e) => { setText(e.target.value); setOpen(true); }} onKeyDown={key}
          className="min-w-0 flex-1 bg-transparent py-1.5 pl-1 text-neutral-800 outline-none placeholder:text-neutral-500 disabled:cursor-not-allowed disabled:text-neutral-500" />
        {value && !disabled && (
          <Tip label="Clear assignee">
            <button type="button" aria-label="Clear assignee" onClick={() => { setOpen(false); setText(""); onPick(null, null); }}
              className="rounded p-0.5 text-neutral-500 hover:bg-neutral-150 hover:text-neutral-800"><X size={14} /></button>
          </Tip>
        )}
        <ChevronDown size={14} className="shrink-0 text-neutral-500" />
      </div>
      {open && !disabled && (
        <ul id={listId} role="listbox" className="absolute right-0 left-0 z-[60] mt-1 max-h-72 overflow-auto rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg">
          {people === null ? <li className="px-3 py-1.5 text-sm text-neutral-500">Loading…</li>
            : error ? <li role="alert" className="px-3 py-1.5 text-sm text-red-600">{error}</li>
            : list.length === 0 ? <li className="px-3 py-1.5 text-sm text-neutral-500">{text ? "No one matches." : "No one can be assigned."}</li>
            : list.map((p, i) => (
              <li key={p.id} role="option" aria-selected={p.id === value}
                onMouseDown={(e) => { e.preventDefault(); pick(p); }} onMouseEnter={() => setHi(i)}
                className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 ${i === hi ? "bg-primary-100" : ""}`}>
                <span className="flex-1 truncate">{p.name} {p.roles && <span className="text-xs text-neutral-500">{p.roles}</span>}</span>
                {p.id === value && <Check size={14} className="text-primary-600" />}
              </li>
            ))}
          {people !== null && !error && list.length > 0 && text && <li className="px-3 py-1 text-xs text-neutral-500">No one else matches.</li>}
        </ul>
      )}
    </div>
  );
}

/* ---------- the edit view's panel ---------- */

/**
 * Review Workflows (Strapi's panel): Review stage and Assignee, the last move, the hints. Only on
 * the Draft tab of a type with a workflow; "Save this entry to set a review stage." before the
 * entry (this locale) exists. A move or an assignment shows its refusal under its field.
 */
export const ReviewPanel = observer(({ entry, opts, error, stages, onChanged }: {
  entry: { type: string; document_id: string; locale?: string } | null;
  opts: ReviewOptions | null; error: string | null; stages: Stage[]; onChanged: () => void;
}) => {
  const db = useDb();
  const [busy, setBusy] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  // While a move or an assignment runs, the picked value shows (the server's answer replaces it).
  const [pending, setPending] = useState<{ stage?: string; assignee?: { id: string | null; name: string | null } } | null>(null);
  useEffect(() => { setPending(null); }, [opts]);
  const head = <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">Review Workflows</h2>;
  if (!entry) {
    return (
      <section aria-label="Review Workflows" className="rounded-md bg-neutral-0 p-4 shadow-sm">
        {head}
        <p className="text-sm text-neutral-600">Save this entry to set a review stage.</p>
      </section>
    );
  }
  async function move(id: string) {
    if (!entry) return;
    setBusy(true); setMoveError(null); setPending({ stage: id });
    const o = await db.run.move_stage.start({ ...entry, stage_id: Number(id) }).done;
    setBusy(false);
    if (!o.ok) { setPending(null); setMoveError(o.error.message); showToast("Could not update the review stage.", "error"); return; }
    showToast("Review stage updated.");
    onChanged();
  }
  async function assign(id: string | null, name: string | null) {
    if (!entry) return;
    setBusy(true); setAssignError(null); setPending({ assignee: { id, name } });
    const o = await db.run.assign_entry.start({ ...entry, assignee_id: id ?? "" }).done;
    setBusy(false);
    if (!o.ok) { setPending(null); setAssignError(o.error.message); return; }
    showToast(id ? "Assignee updated." : "Assignee cleared.");
    onChanged();
  }
  const stageId = pending?.stage ?? (opts?.stage_id != null ? String(opts.stage_id) : null);
  const allowed = (opts?.allowed_stage_ids ?? []).map(String);
  const assignee = pending?.assignee ?? { id: opts?.assignee_id ?? null, name: opts?.assignee_name ?? null };
  const since = opts ? sinceLine(opts.stage_name, opts.stage_changed_at, opts.stage_changed_by_name) : null;
  return (
    <section aria-label="Review Workflows" className="rounded-md bg-neutral-0 p-4 shadow-sm">
      {head}
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : !opts ? <p className="text-sm text-neutral-500">Loading…</p> : (
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-neutral-800">Review stage</span>
          <StageSelect stages={stages} currentId={stageId} allowed={allowed} disabled={busy || allowed.length === 0} onPick={(id) => void move(id)} />
          {moveError && <p role="alert" className="text-sm text-red-600">{moveError}</p>}
          {!moveError && opts.hint && <p className="text-sm text-neutral-600">{opts.hint}</p>}
          {since && <Tip label={fullDate(opts.stage_changed_at ?? null)}><p className="text-xs text-neutral-500">{since}</p></Tip>}
          <span className="mt-3 text-sm font-semibold text-neutral-800">Assignee</span>
          <AssigneePicker entry={entry} value={assignee.id} valueName={assignee.name} disabled={busy || !opts.may_assign} onPick={(id, name) => void assign(id, name)} />
          {assignError && <p role="alert" className="text-sm text-red-600">{assignError}</p>}
          {/* The language hint above already says why (wireframe state 5); else the stage rule. */}
          {!assignError && !opts.may_assign && opts.stage_name && !opts.hint?.startsWith("You may not change the review stage of entries in") && (
            <p className="text-sm text-neutral-600">You may not change the assignee while the entry is in "{opts.stage_name}"</p>
          )}
        </div>
      )}
    </section>
  );
});

/* ---------- the queue's "Move to…" ---------- */

/** Move to…: asks review_options when it opens, so it lists only the moves this person may make. */
export function MoveToMenu({ entry, stages }: { entry: { type: string; document_id: string; locale?: string }; stages: Stage[] }) {
  const db = useDb();
  const [allowed, setAllowed] = useState<string[] | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const item = "flex cursor-pointer items-center gap-2 px-3 py-1.5 data-[highlighted]:bg-primary-100";
  async function load() {
    setAllowed(null); setHint(null);
    const o = await db.run.review_options.start(entry).done;
    if (!o.ok) { setAllowed([]); setHint(o.error.message); return; }
    const v = o.value as ReviewOptions;
    setAllowed(v.allowed_stage_ids.map(String));
    setHint(v.allowed_stage_ids.length === 0 ? v.hint ?? "No moves available" : null);
  }
  async function move(id: string) {
    const o = await db.run.move_stage.start({ ...entry, stage_id: Number(id) }).done;
    if (!o.ok) showToast(o.error.message, "error");
    else showToast("Review stage updated.");
  }
  return (
    <Menu.Root onOpenChange={(d) => { if (d.open) void load(); }} onSelect={(d) => void move(d.value)}>
      <Menu.Trigger onClick={(e) => e.stopPropagation()}
        className="flex items-center gap-1 rounded border border-neutral-200 bg-neutral-0 px-3 py-1 text-sm font-semibold text-neutral-800 hover:border-neutral-500">
        Move to… <ChevronDown size={12} />
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content onClick={(e) => e.stopPropagation()} className="z-50 min-w-48 rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
            {allowed === null ? <div className="px-3 py-1.5 text-sm text-neutral-500">Loading…</div>
              : allowed.length === 0 ? <div className="max-w-64 px-3 py-1.5 text-sm text-neutral-600">{hint}</div>
              : stages.filter((s) => allowed.includes(s.id)).map((s) => (
                <Menu.Item key={s.id} value={s.id} className={item}><StageDot color={s.color} /> {s.name}</Menu.Item>
              ))}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
}

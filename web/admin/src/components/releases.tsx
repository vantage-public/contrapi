import { Dialog } from "@ark-ui/react/dialog";
import { Menu } from "@ark-ui/react/menu";
import { Popover } from "@ark-ui/react/popover";
import { Portal } from "@ark-ui/react/portal";
import { RadioGroup } from "@ark-ui/react/radio-group";
import { Ellipsis, ExternalLink, Pencil, Plus, Trash2, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { observer, useCollection } from "@vantage-ui/client/react";
import { useNavigate } from "react-router";
import { useDb } from "../db";
import { CHIP, MODE_CHOICES, OUTCOME, releasePath, releasesPath, type ActionType, type ChipKind, type ReleaseMode } from "../releases";
import { SimpleSelect } from "./ui";
import { showToast } from "./Toaster";

/*
 * Chunk 14's pieces: the release chip, the New / Edit release dialog, the Add to release dialog,
 * the edit view's Releases box, the list's "To be released in" cell, the Publish / Unpublish
 * toggle and an entry's status cell. The *View components take plain props (the /gallery shows
 * them with sample data); the connected ones read and write through the release actions.
 * Spec: agents/chunks/14-releases/notes/screens.md, mockups/*.approved.png (no schedule parts)
 */

/** The 7 draft & publish types, named one at a time (the release tables' Content-type column). */
export const TYPE_NAME: Record<string, string> = {
  article: "Article", global: "Global", page: "Page", plan: "Plan", product: "Product",
  redirection: "Redirection", testimonial: "Testimonial",
};
export const typeName = (k: string) => TYPE_NAME[k] ?? k;

export function ReleaseChip({ kind }: { kind: ChipKind | null | undefined }) {
  if (!kind) return <span className="text-neutral-500">…</span>;
  const c = CHIP[kind];
  return <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${c.cls}`}>{c.label}</span>;
}

const btn = "rounded border border-neutral-200 bg-neutral-0 px-4 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500";
const primary = "rounded bg-primary-600 px-4 py-1.5 font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50";

function Shell({ title, onClose, children, footer, width = "w-[30rem]" }: {
  title: string; onClose: () => void; children: ReactNode; footer: ReactNode; width?: string;
}) {
  return (
    <Dialog.Root open onOpenChange={(d) => !d.open && onClose()}>
      <Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
        <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center">
          <Dialog.Content className={`${width} max-w-[95vw] rounded-md bg-neutral-0 shadow-xl`}>
            <div className="flex items-center justify-between border-b border-neutral-150 px-6 py-4">
              <Dialog.Title className="font-semibold text-neutral-800">{title}</Dialog.Title>
              <Dialog.CloseTrigger aria-label="Close" className="text-neutral-600 hover:text-neutral-800"><X size={16} /></Dialog.CloseTrigger>
            </div>
            <div className="px-6 py-5 text-neutral-800">{children}</div>
            <div className="flex justify-end gap-2 border-t border-neutral-150 bg-neutral-100 px-6 py-3">{footer}</div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

/* ---------- New / Edit release ---------- */

export type ReleaseDraft = { id?: string; name: string; mode: ReleaseMode };

/** The form: "Release name" and "Release mode" (schedule postponed). Errors under their field. */
export function ReleaseFormView({ draft, onChange, nameError, error, pending, onCancel, onSubmit }: {
  draft: ReleaseDraft; onChange: (d: ReleaseDraft) => void; nameError?: string | null; error?: string | null;
  pending?: boolean; onCancel: () => void; onSubmit: () => void;
}) {
  const editing = Boolean(draft.id);
  return (
    <Shell
      title={editing ? "Edit release" : "New release"}
      onClose={onCancel}
      footer={<>
        <button type="button" className={btn} onClick={onCancel}>Cancel</button>
        <button type="button" className={primary} disabled={pending || draft.name.trim() === ""} onClick={onSubmit}>
          {pending ? "Saving…" : editing ? "Save" : "Create release"}
        </button>
      </>}
    >
      <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="flex flex-col gap-5">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Release name <span className="text-red-600">*</span></span>
          <input
            autoFocus
            value={draft.name}
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
            aria-invalid={Boolean(nameError)}
            className={`rounded border px-3 py-1.5 outline-none focus:border-primary-600 ${nameError ? "border-red-600" : "border-neutral-200"}`}
          />
          {nameError && <span role="alert" className="text-sm text-red-600">{nameError}</span>}
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">Release mode</legend>
          <RadioGroup.Root value={draft.mode} onValueChange={(d) => d.value && onChange({ ...draft, mode: d.value as ReleaseMode })} className="flex flex-col gap-2">
            {MODE_CHOICES.map((c) => (
              <RadioGroup.Item key={c.value} value={c.value}
                className="flex cursor-pointer gap-2 rounded border border-neutral-200 px-3 py-2 data-[state=checked]:border-neutral-800">
                <RadioGroup.ItemControl className="mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-neutral-500 data-[state=checked]:border-primary-600 data-[state=checked]:after:block data-[state=checked]:after:h-2 data-[state=checked]:after:w-2 data-[state=checked]:after:rounded-full data-[state=checked]:after:bg-primary-600" />
                <span>
                  <RadioGroup.ItemText className="font-semibold">{c.label}</RadioGroup.ItemText>
                  <span className="block text-sm text-neutral-600">{c.help}</span>
                </span>
                <RadioGroup.ItemHiddenInput />
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
        </fieldset>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </form>
    </Shell>
  );
}

/** The form, saved through save_release; `onSaved` gets the release id. */
export function ReleaseFormDialog({ initial, onClose, onSaved }: {
  initial?: ReleaseDraft; onClose: () => void; onSaved: (id: string) => void;
}) {
  const db = useDb();
  const [draft, setDraft] = useState<ReleaseDraft>(initial ?? { name: "", mode: "all_or_nothing" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit() {
    if (pending || draft.name.trim() === "") return;
    setPending(true);
    setError(null);
    const o = await db.run.save_release.start({ ...(draft.id ? { id: Number(draft.id) } : {}), name: draft.name, release_mode: draft.mode }).done;
    setPending(false);
    if (!o.ok) { setError(o.error.message); return; }
    onSaved(String((o.value as { id: number }).id));
  }
  // The name's own refusals go under the name (Strapi's drawer); anything else under the form.
  const nameError = error && /name|called/i.test(error) ? error : null;
  return (
    <ReleaseFormView draft={draft} onChange={setDraft} nameError={nameError} error={nameError ? null : error}
      pending={pending} onCancel={onClose} onSubmit={() => { void submit(); }} />
  );
}

/* ---------- Publish | Unpublish ---------- */

export function ActionToggle({ value, onChange, disabled, label = "Action" }: {
  value: ActionType; onChange?: (v: ActionType) => void; disabled?: boolean; label?: string;
}) {
  const part = (v: ActionType, text: string) => (
    <button
      type="button"
      aria-pressed={value === v}
      disabled={disabled}
      onClick={() => value !== v && onChange?.(v)}
      className={`px-3 py-1 text-sm ${value === v ? "bg-neutral-150 font-semibold text-neutral-800" : "bg-neutral-0 text-neutral-600 hover:text-neutral-800"} disabled:cursor-not-allowed`}
    >
      {text}
    </button>
  );
  return (
    <span role="group" aria-label={label} className="inline-flex overflow-hidden rounded border border-neutral-200 [&>button+button]:border-l [&>button+button]:border-neutral-200">
      {part("publish", "Publish")}
      {part("unpublish", "Unpublish")}
    </span>
  );
}

/* ---------- Add to release ---------- */

export type ReleaseOption = { id: string; name: string };

export function AddToReleaseView({ many, releases, value, action, onPick, onAction, pending, error, onCancel, onContinue, onOpenList, onNewRelease }: {
  many: boolean; releases: ReleaseOption[] | null; value: string; action: ActionType;
  onPick: (id: string) => void; onAction: (a: ActionType) => void; pending?: boolean; error?: string | null;
  onCancel: () => void; onContinue: () => void; onOpenList: () => void; onNewRelease: () => void;
}) {
  const none = releases !== null && releases.length === 0;
  return (
    <Shell
      title="Add to release"
      onClose={onCancel}
      footer={<>
        <button type="button" className={btn} onClick={onCancel}>Cancel</button>
        <button type="button" className={primary} disabled={pending || none || !value} onClick={onContinue}>{pending ? "Adding…" : "Continue"}</button>
      </>}
    >
      {releases === null ? (
        <p className="text-neutral-600">Loading releases…</p>
      ) : none ? (
        <div className="flex flex-col gap-3">
          <p>No available releases. Open the list of releases and create a new one from there.</p>
          <div className="flex gap-2">
            <button type="button" className={btn} onClick={onOpenList}>Open the list of releases</button>
            <button type="button" className={primary} onClick={onNewRelease}><Plus size={14} className="mr-1 inline" />New release</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold">Select a release</span>
            <SimpleSelect ariaLabel="Select a release" placeholder="Select" value={value} onChange={onPick} className="w-full"
              options={releases.map((r) => ({ value: r.id, label: r.name }))} />
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-semibold">What do you want to do with {many ? "these entries" : "this entry"}?</span>
            <span><ActionToggle value={action} onChange={onAction} label="Publish or unpublish" /></span>
          </div>
          <button type="button" onClick={onNewRelease} className="self-start text-sm font-semibold text-primary-600 hover:underline">
            <Plus size={12} className="mr-1 inline" />New release
          </button>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
    </Shell>
  );
}

/**
 * Add one entry (the edit view) or several (the list's bulk bar) to a planned release, in the
 * locale shown. The release list leaves out releases that hold this one entry already; with
 * several, duplicates are counted by add_to_release. "New release" (ours, Q12) opens the release
 * form and adds the entries once it exists.
 */
export const AddToReleaseDialog = observer(({ type, locale, documentIds, onClose, onAdded }: {
  type: string; locale: string | null; documentIds: string[]; onClose: () => void; onAdded?: () => void;
}) => {
  const db = useDb();
  const navigate = useNavigate();
  const many = documentIds.length > 1;
  const planned = useCollection(db.releases.where({ state: "planned" }).sort("name", "asc"));
  const holding = useCollection(db.entry_releases.where({ entry_type: type, document_id: documentIds[0] ?? "", ...(locale ? { locale } : {}) }));
  const held = new Set(many ? [] : holding.items.map((r) => String(r.release_id)));
  const ready = planned.loadState !== "loading" && (many || holding.loadState !== "loading");
  const releases = ready ? planned.items.filter((r) => !held.has(r.id)).map((r) => ({ id: r.id, name: r.name ?? "Untitled" })) : null;
  const [value, setValue] = useState("");
  const [action, setAction] = useState<ActionType>("publish");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function add(releaseId: string) {
    setPending(true);
    setError(null);
    const o = await db.run.add_to_release.start({ release_id: Number(releaseId), type, document_ids: documentIds, ...(locale ? { locale } : {}), action_type: action }).done;
    setPending(false);
    if (!o.ok) { setError(o.error.message); return; }
    const r = o.value as { added: number; already_in_release: number; total: number };
    if (many) {
      showToast("Successfully added to release.", "success",
        r.already_in_release > 0 ? `${r.already_in_release} out of ${r.total} entries were already in the release.` : undefined);
    } else if (r.added === 0) {
      showToast("This entry is already in the release", "error");
    } else {
      showToast("Entry added to release");
    }
    onAdded?.();
    onClose();
  }

  if (creating) {
    return <ReleaseFormDialog onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); void add(id); }} />;
  }
  return (
    <AddToReleaseView many={many} releases={releases} value={value} action={action} onPick={setValue} onAction={setAction}
      pending={pending} error={error} onCancel={onClose} onContinue={() => { if (value) void add(value); }}
      onOpenList={() => { onClose(); navigate(releasesPath); }} onNewRelease={() => setCreating(true)} />
  );
});

/* ---------- the edit view's Releases box ---------- */

export type PanelItem = { action_id: string; release_id: string; release_name: string; type: ActionType; problem?: string | null };

export function ReleasesPanelView({ items, canManage, onRemove, onOpen }: {
  items: PanelItem[]; canManage: boolean; onRemove?: (actionId: string) => void; onOpen: (releaseId: string) => void;
}) {
  if (items.length === 0) return null;
  // Authors read their entries' releases here only (Q1): the name is no link for them.
  const name = (i: PanelItem) => canManage
    ? <button type="button" onClick={() => onOpen(i.release_id)} className="font-semibold hover:underline">{i.release_name}</button>
    : <span className="font-semibold">{i.release_name}</span>;
  return (
    <section aria-label="Releases" className="rounded-md bg-neutral-0 p-4 text-sm shadow-sm">
      <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">Releases</h2>
      <ul className="divide-y divide-neutral-150">
        {items.map((i) => (
          <li key={i.action_id} className="flex items-start justify-between gap-2 py-2">
            <div className="min-w-0">
              {i.problem && i.type === "publish" ? (
                <>
                  <p>Not ready to be published in {name(i)}</p>
                  <p className="text-red-700">{i.problem}</p>
                </>
              ) : (
                <p>
                  {i.type === "publish" ? "Will be published in" : "Will be unpublished in"}{" "}{name(i)}
                </p>
              )}
            </div>
            {canManage && (
              <Menu.Root onSelect={(d) => { if (d.value === "remove") onRemove?.(i.action_id); else if (d.value === "open") onOpen(i.release_id); }}>
                <Menu.Trigger aria-label={`Release ${i.release_name}: more`} className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-neutral-200 text-neutral-600 hover:border-neutral-500">
                  <Ellipsis size={14} />
                </Menu.Trigger>
                <Portal>
                  <Menu.Positioner>
                    <Menu.Content className="z-50 min-w-48 rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
                      <Menu.Item value="remove" className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-red-600 data-[highlighted]:bg-primary-100"><Trash2 size={14} /> Remove from release</Menu.Item>
                      <Menu.Item value="open" className="flex cursor-pointer items-center gap-2 px-3 py-1.5 data-[highlighted]:bg-primary-100"><Pencil size={14} /> Edit release</Menu.Item>
                    </Menu.Content>
                  </Menu.Positioner>
                </Portal>
              </Menu.Root>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The planned releases this entry × locale is in (entry_releases, live), with "Not ready to be
 * published in" when its draft would block a publish (check_publish, the same rules). Authors
 * see it read-only (Q1); people who may publish the language get Remove / Edit release.
 */
export const ReleasesPanel = observer(({ type, documentId, locale, canManage, watch }: {
  type: string; documentId: string; locale: string | null; canManage: boolean; watch: string;
}) => {
  const db = useDb();
  const navigate = useNavigate();
  const { items } = useCollection(db.entry_releases.where({ entry_type: type, document_id: documentId, ...(locale ? { locale } : {}) }).sort("release_name", "asc"));
  const publishes = items.some((r) => r.type === "publish");
  const problem = useEntryProblem(publishes ? { type, document_ids: [documentId], ...(locale ? { locale } : {}) } : null, watch);
  const list: PanelItem[] = items.map((r) => ({
    action_id: r.id, release_id: String(r.release_id), release_name: r.release_name ?? "Untitled",
    type: (r.type ?? "publish") as ActionType, problem,
  }));
  async function remove(actionId: string) {
    const o = await db.run.remove_from_release.start({ action_id: Number(actionId) }).done;
    if (!o.ok) showToast(o.error.message, "error");
    else showToast("Entry removed from release");
  }
  return <ReleasesPanelView items={list} canManage={canManage} onRemove={(id) => { void remove(id); }} onOpen={(id) => navigate(releasePath(id))} />;
});

/** The first problem of this entry's draft as published (check_publish), or null. */
function useEntryProblem(args: { type: string; document_ids: string[]; locale?: string } | null, watch: string) {
  const db = useDb();
  const [state, setState] = useState<{ key: string; problem: string | null }>({ key: "", problem: null });
  const key = args ? `${args.type}|${args.document_ids[0]}|${args.locale ?? ""}|${watch}` : "";
  useEffect(() => {
    if (!args) return undefined;
    let live = true;
    void db.run.check_publish.start(args).done.then((o) => {
      if (!live) return;
      const e = o.ok ? (o.value as { entries?: { problem: string | null }[] }).entries?.[0] : null;
      setState({ key, problem: e?.problem ?? null });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, key]);
  return state.key === key ? state.problem : null;
}

/* ---------- the list's "To be released in" ---------- */

export type CellItem = { release_id: string; release_name: string; type: ActionType };

export function ReleaseListCellView({ items, onOpen }: { items: CellItem[]; onOpen: (releaseId: string) => void }) {
  if (items.length === 0) return <span className="text-neutral-500">-</span>;
  return (
    <Popover.Root positioning={{ placement: "bottom-start" }}>
      <Popover.Trigger onClick={(e) => e.stopPropagation()} className="text-primary-600 underline-offset-2 hover:underline">
        {items.length} {items.length === 1 ? "release" : "releases"}
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content onClick={(e) => e.stopPropagation()} className="z-50 min-w-56 rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
            {items.map((i) => (
              <button key={`${i.release_id}`} type="button" onClick={() => onOpen(i.release_id)}
                className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left hover:bg-primary-100">
                <span className="font-semibold text-neutral-800">{i.release_name}</span>
                <span className="text-sm text-neutral-600">{i.type === "publish" ? "Publish" : "Unpublish"}</span>
              </button>
            ))}
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

/* ---------- an entry's status in a release ---------- */

export function EntryStatus({ planned, ready, problem, outcome, reason }: {
  planned: boolean; ready: boolean; problem?: string | null; outcome?: string | null; reason?: string | null;
}) {
  if (planned) {
    if (ready) return <span className="text-[#2f6846]">Ready</span>;
    return <span><span className="block">Not ready</span>{problem && <span className="block text-sm text-red-700">{problem}</span>}</span>;
  }
  const o = OUTCOME[outcome ?? ""];
  if (!o) return <span className="text-neutral-500">-</span>;
  const tone = o.tone === "ok" ? "text-[#2f6846]" : o.tone === "warn" ? "text-amber-800" : "text-red-700";
  const why = reason ?? o.help;
  return (
    <span>
      <span className={`block ${tone}`}>{o.label}</span>
      {why && <span className={`block text-sm ${o.tone === "warn" ? "text-neutral-600" : "text-red-700"}`}>{why}</span>}
    </span>
  );
}

export function OpenEntryLink({ href }: { href: string | null }) {
  if (!href) return null;
  return <a href={href} className="inline-flex items-center gap-1 text-primary-600 hover:underline"><ExternalLink size={12} /> Open entry</a>;
}

import { Dialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { ChevronLeft, ChevronRight, CircleAlert, Copy, Info, Keyboard, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";
import { fullDate, relativeDate } from "../../format";
import { showToast } from "../Toaster";
import { Tip } from "../ui";

export const MOD = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";
const ALT = MOD === "⌘" ? "⌥" : "Alt+";

/** What the Entry panel's Publish button does; `reason` is the tooltip while it is disabled. */
export type PublishState = { disabled: boolean; reason?: string; busy: boolean; onPublish: () => void };

/** The right column's Entry panel: Publish (draft & publish types, chunk 06) and Save. */
export function EntryPanel({
  draftAndPublish, canSave, saving, onSave, publish, children,
}: {
  draftAndPublish: boolean; canSave: boolean; saving: boolean; onSave: () => void;
  publish?: PublishState; children?: ReactNode;
}) {
  const off = !publish || publish.disabled || publish.busy || saving;
  return (
    <section aria-label="Entry" className="rounded-md bg-neutral-0 p-4 shadow-sm">
      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">Entry</h2>
      <div className="flex flex-col gap-2">
        {/* Chunk 09: no Publish at all for someone whose roles don't publish this entry. */}
        {draftAndPublish && publish && (
          <Tip label={(publish?.disabled && publish.reason) || `Publish (${MOD}⇧↵)`}>
            <span>
              <button
                type="button"
                onClick={publish?.onPublish}
                disabled={off}
                className="w-full rounded bg-primary-600 px-4 py-2 font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {publish?.busy ? "Publishing…" : "Publish"}
              </button>
            </span>
          </Tip>
        )}
        <Tip label={`Save (${MOD}S)`}>
          <button
            type="button"
            onClick={onSave}
            disabled={!canSave || saving}
            className={`w-full rounded px-4 py-2 font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
              draftAndPublish
                ? "border border-primary-200 bg-primary-100 text-primary-600 hover:border-primary-500"
                : "bg-primary-600 text-white hover:bg-primary-700"
            }`}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </Tip>
      </div>
      {children}
    </section>
  );
}

function When({ iso, by }: { iso: string | null | undefined; by?: string | null }) {
  if (!iso) return <span className="text-neutral-500">-</span>;
  return (
    <span>
      <Tip label={fullDate(iso)}><span>{relativeDate(iso)}</span></Tip>
      {by ? <> by <span className="font-semibold">{by}</span></> : null}
    </span>
  );
}

/** Who created, changed and published the entry, and when; always visible (Q6). */
export function InformationPanel({
  createdAt, createdBy, updatedAt, updatedBy, publishedAt, publishedBy, documentId,
}: {
  createdAt?: string | null; createdBy?: string | null;
  updatedAt?: string | null; updatedBy?: string | null;
  publishedAt?: string | null; publishedBy?: string | null; documentId?: string | null;
}) {
  const row = "flex items-baseline justify-between gap-3 py-1 [&>dt]:shrink-0 [&>dt]:whitespace-nowrap";
  return (
    <section aria-label="Information" className="rounded-md bg-neutral-0 p-4 text-sm shadow-sm">
      <h2 className="mb-2 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
        <Info size={12} /> Information
      </h2>
      <dl>
        <div className={row}><dt className="text-neutral-600">Created</dt><dd className="text-right"><When iso={createdAt} by={createdBy} /></dd></div>
        <div className={row}><dt className="text-neutral-600">Last update</dt><dd className="text-right"><When iso={updatedAt} by={updatedBy} /></dd></div>
        {publishedAt !== undefined && (
          <div className={row}><dt className="text-neutral-600">Published</dt><dd className="text-right">{publishedAt ? <When iso={publishedAt} by={publishedBy} /> : <span className="text-neutral-500">Not yet</span>}</dd></div>
        )}
        {documentId && (
          <div className={row}>
            <dt className="text-neutral-600">Document ID</dt>
            <dd className="flex min-w-0 items-center gap-1">
              <code className="truncate font-mono text-xs text-neutral-800">{documentId}</code>
              <Tip label="Copy document ID">
                <button
                  type="button"
                  aria-label="Copy document ID"
                  onClick={() => { void navigator.clipboard?.writeText(documentId); showToast("Copied document ID"); }}
                  className="rounded p-1 text-neutral-500 hover:bg-neutral-150"
                >
                  <Copy size={12} />
                </button>
              </Tip>
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}

export type ElsewhereState =
  | { kind: "quiet"; who: string }
  | { kind: "merged"; who: string; clashes: string[] }
  | { kind: "deleted"; who: string };

/** Someone else saved or deleted the open entry (ours; keyboard-and-live.md). */
export function ChangedElsewhereBanner({
  state, onDismiss, onBack,
}: { state: ElsewhereState; onDismiss?: () => void; onBack?: () => void }) {
  if (state.kind === "quiet") {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-neutral-600">
        <Info size={14} /> Updated by {state.who} just now
      </p>
    );
  }
  if (state.kind === "deleted") {
    return (
      <div role="alert" className="flex items-center gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-red-700">
        <CircleAlert size={18} className="shrink-0" />
        <span className="flex-1"><span className="font-semibold">{state.who} deleted this entry.</span> You can still copy its text; it can't be saved.</span>
        {onBack && <button type="button" onClick={onBack} className="rounded border border-red-300 bg-neutral-0 px-3 py-1 font-semibold hover:border-red-500">Back to the list</button>}
      </div>
    );
  }
  return (
    <div role="alert" className="flex items-start gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900">
      <TriangleAlert size={18} className="mt-0.5 shrink-0 text-amber-600" />
      <div className="flex-1">
        <p><span className="font-semibold">{state.who} saved this entry just now;</span> their changes are in. Your unsaved changes are kept.</p>
        {state.clashes.length > 0 && (
          <p className="mt-1">
            If you save, your version of {state.clashes.join(", ")} replaces {state.who}'s.
          </p>
        )}
      </div>
      {onDismiss && (
        <button type="button" aria-label="Dismiss" onClick={onDismiss} className="rounded p-1 hover:bg-amber-100"><X size={14} /></button>
      )}
    </div>
  );
}

/** Under a field both people changed: their value, and Use theirs. */
export function ClashNotice({ who, theirs, onUseTheirs }: { who: string; theirs: string; onUseTheirs: () => void }) {
  return (
    <span className="mt-1 flex flex-wrap items-center gap-2 rounded bg-amber-50 px-2 py-1 text-amber-900">
      <span className="min-w-0 break-words">{who} also changed this: <span className="font-semibold">{theirs || "(empty)"}</span></span>
      <button type="button" onClick={onUseTheirs} className="font-semibold text-primary-600 hover:underline">Use theirs</button>
    </span>
  );
}

/** "‹ 3 of 11 ›" next to the title: the entry's place in the list it was opened from. */
export function EntryNavigator({
  pos, total, onPrev, onNext,
}: { pos: number | null; total: number | null; onPrev?: () => void; onNext?: () => void }) {
  const btn = "flex h-7 w-7 items-center justify-center rounded border border-neutral-200 bg-neutral-0 text-neutral-600 hover:border-neutral-500 disabled:opacity-40";
  return (
    <div className="flex items-center gap-1 text-sm text-neutral-600" aria-label="Entry in the list">
      <Tip label={`Previous entry (K or ${MOD}${ALT}↑)`}>
        <button type="button" aria-label="Previous entry" disabled={!onPrev} onClick={onPrev} className={btn}><ChevronLeft size={14} /></button>
      </Tip>
      <span className="min-w-16 text-center tabular-nums">{pos === null || total === null ? "…" : `${pos + 1} of ${total}`}</span>
      <Tip label={`Next entry (J or ${MOD}${ALT}↓)`}>
        <button type="button" aria-label="Next entry" disabled={!onNext} onClick={onNext} className={btn}><ChevronRight size={14} /></button>
      </Tip>
    </div>
  );
}

/** Strapi's question before leaving with unsaved changes. */
export function UnsavedDialog({ open, onCancel, onConfirm }: { open: boolean; onCancel: () => void; onConfirm: () => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={(d) => !d.open && onCancel()} role="alertdialog">
      <Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
        <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center">
          <Dialog.Content className="w-[26rem] rounded-md bg-neutral-0 shadow-xl">
            <Dialog.Title className="border-b border-neutral-150 px-6 py-4 text-center font-semibold text-neutral-800">Confirmation</Dialog.Title>
            <div className="flex flex-col items-center gap-3 px-6 py-5 text-center text-neutral-800">
              <TriangleAlert size={24} className="text-red-600" />
              <Dialog.Description>You have unsaved changes, are you sure you want to leave?</Dialog.Description>
            </div>
            <div className="flex justify-between gap-2 border-t border-neutral-150 bg-neutral-100 px-6 py-3">
              <Dialog.CloseTrigger className="rounded border border-neutral-200 bg-neutral-0 px-4 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500">Cancel</Dialog.CloseTrigger>
              <button type="button" onClick={onConfirm} className="rounded bg-red-600 px-4 py-1.5 font-semibold text-white hover:bg-red-700">Confirm</button>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

export const SHORTCUTS: [string, string][] = [
  [`${MOD}S or ${MOD}↵`, "Save"],
  [`${MOD}⇧↵`, "Publish"],
  [`J or ${MOD}${ALT}↓`, "Next entry"],
  [`K or ${MOD}${ALT}↑`, "Previous entry"],
  [`${MOD}K`, "Search types and entries"],
  [`${MOD}B, ${MOD}I, ${MOD}U, ${MOD}E, ${MOD}⇧S`, "Bold, italic, underline, code, strikethrough (rich text)"],
  ["?", "This list"],
];

/** "?" opens the list of keyboard shortcuts. */
export function ShortcutsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={(d) => !d.open && onClose()}>
      <Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
        <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center">
          <Dialog.Content className="w-[30rem] rounded-md bg-neutral-0 shadow-xl">
            <div className="flex items-center justify-between border-b border-neutral-150 px-6 py-4">
              <Dialog.Title className="flex items-center gap-2 font-semibold text-neutral-800"><Keyboard size={16} /> Keyboard shortcuts</Dialog.Title>
              <Dialog.CloseTrigger aria-label="Close" className="rounded p-1 text-neutral-500 hover:bg-neutral-100"><X size={16} /></Dialog.CloseTrigger>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 px-6 py-4 text-sm">
              {SHORTCUTS.map(([k, what]) => (
                <div key={k} className="contents">
                  <dt><kbd className="rounded border border-neutral-200 bg-neutral-100 px-1.5 py-0.5 font-mono text-xs">{k}</kbd></dt>
                  <dd className="text-neutral-800">{what}</dd>
                </div>
              ))}
            </dl>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

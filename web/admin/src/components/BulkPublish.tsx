import { Dialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { observer } from "@vantage-ui/client/react";
import { CircleCheck, CircleX, Pencil, RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { editPath, type ContentType } from "../contentTypes";
import { useDb, type ContentRow } from "../db";
import { ConfirmShell } from "./edit/publish";
import { refusalText } from "./edit/form";
import { StatusBadge, Tip } from "./ui";

/*
 * The list's bulk Publish and Unpublish (agents/chunks/06-draft-publish/notes/bulk.md).
 * Publish opens Strapi's "Publish entries" table: check_publish runs the server's own rules on
 * each draft (nothing written); only ready entries can be ticked; one publish_entries run sends
 * the ticked ones, all or nothing.
 */

type Check = { document_id: string; title: string | null; problem: string | null };

const pubStatus = (row: ContentRow, check: Check | undefined) => {
  if (check?.problem) return { kind: "problem" as const, text: check.problem };
  const s = String(row.status ?? "");
  if (s === "published") return { kind: "published" as const, text: "Already published" };
  if (s === "modified") return { kind: "changes" as const, text: "Ready to publish changes" };
  return { kind: "ready" as const, text: "Ready to publish" };
};

export const BulkPublishDialog = observer(({
  t, locale, rows, onClose, onPublished,
}: {
  t: ContentType; locale: string; rows: ContentRow[];
  onClose: () => void; onPublished: (documentIds: string[]) => void;
}) => {
  const db = useDb();
  const [checks, setChecks] = useState<Record<string, Check> | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const docs = rows.map((r) => String(r.document_id));
  const localeArg = t.localized ? { locale } : {};

  async function check() {
    setCheckError(null);
    const o = await db.run.check_publish.start({ type: t.key, document_ids: docs, ...localeArg }).done;
    if (!o.ok) { setCheckError(refusalText(o.error.message)); return; }
    const entries = (o.value as { entries: Check[] }).entries;
    const map = Object.fromEntries(entries.map((e) => [e.document_id, e]));
    setChecks(map);
    // Ticked at first: every entry that is ready (Draft or Modified, no problem); a refresh
    // keeps the person's ticks on entries still ready.
    setTicked((prev) => rows
      .filter((r) => {
        const s = pubStatus(r, map[String(r.document_id)]).kind;
        const d = String(r.document_id);
        return s !== "problem" && (prev === null ? s !== "published" : prev.includes(d));
      })
      .map((r) => String(r.document_id)));
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void check(); }, []);

  const statuses = rows.map((r) => pubStatus(r, checks?.[String(r.document_id)]));
  const count = (k: string) => statuses.filter((s) => s.kind === k).length;
  const chosen = (ticked ?? []).filter((d) => docs.includes(d));

  async function publish() {
    setPending(true);
    setError(null);
    const o = await db.run.publish_entries.start({ type: t.key, document_ids: chosen, ...localeArg }).done;
    setPending(false);
    setConfirming(false);
    if (!o.ok) {
      // Someone broke an entry meanwhile: nothing was published; show why and check again.
      setError(refusalText(o.error.message));
      void check();
      return;
    }
    onPublished(chosen);
  }

  // Chunk 03: the ticked drafts' related entries without a published version, in total
  // (count_draft_relations; consistency.md "Publish"), said in the confirmation.
  const [draftRelations, setDraftRelations] = useState<number | null>(null);
  const chosenKey = chosen.join(",");
  useEffect(() => {
    if (!confirming || chosen.length === 0) return;
    let live = true;
    setDraftRelations(null);
    void db.run.count_draft_relations.start({ type: t.key, document_ids: chosen, ...localeArg }).done.then((o) => {
      if (live) setDraftRelations(o.ok ? Number((o.value as { count?: number } | undefined)?.count ?? 0) : 0);
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirming, chosenKey]);

  if (confirming) {
    const n = draftRelations ?? 0;
    return (
      <ConfirmShell pending={pending || draftRelations === null} error={null} pendingLabel={pending ? "Publishing…" : "Checking…"} confirmLabel="Publish" onCancel={() => setConfirming(false)} onConfirm={() => { void publish(); }}>
        <Dialog.Description>Are you sure you want to publish {chosen.length === 1 ? "this entry" : `these ${chosen.length} entries`}?</Dialog.Description>
        {n > 0 && (
          <p role="status" className="self-stretch rounded border border-amber-300 bg-amber-50 px-3 py-2 text-left text-sm text-neutral-800">
            {chosen.length === 1 ? "This entry is" : "These entries are"} related to {n === 1 ? "1 draft entry" : `${n} draft entries`}.{" "}
            {n === 1 ? "It will appear on the live site once that entry is published." : "They will appear on the live site once those entries are published."}
          </p>
        )}
      </ConfirmShell>
    );
  }

  const tile = "flex items-center justify-between gap-3 rounded border border-neutral-150 px-4 py-3";
  return (
    <Dialog.Root open onOpenChange={(d) => !d.open && onClose()}>
      <Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
        <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <Dialog.Content className="flex max-h-[calc(100vh-2rem)] w-[52rem] max-w-full flex-col rounded-md bg-neutral-0 shadow-xl">
            <div className="flex items-center justify-between border-b border-neutral-150 px-6 py-4">
              <Dialog.Title className="font-semibold text-neutral-800">Publish entries</Dialog.Title>
              <Dialog.CloseTrigger aria-label="Close" className="rounded p-1 text-neutral-500 hover:bg-neutral-100"><X size={16} /></Dialog.CloseTrigger>
            </div>
            <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-5">
              <div className="grid grid-cols-2 gap-2" aria-label="Summary">
                <div className={tile}><span>Ready to publish</span><span className="font-semibold tabular-nums">{checks ? count("ready") : "…"}</span></div>
                <div className={tile}><span>Already published</span><span className="font-semibold tabular-nums">{checks ? count("published") : "…"}</span></div>
                <div className={tile}><span>Ready to publish changes</span><span className="font-semibold tabular-nums">{checks ? count("changes") : "…"}</span></div>
                <div className={tile}><span>Waiting for action</span><span className={`font-semibold tabular-nums ${count("problem") ? "text-red-600" : ""}`}>{checks ? count("problem") : "…"}</span></div>
              </div>
              {checkError && <p role="alert" className="text-sm text-red-600">{checkError}</p>}
              {error && <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">Nothing was published: {error}</p>}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] table-fixed border-collapse text-left">
                  <thead>
                    <tr className="border-b border-neutral-150 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                      <th className="w-10 py-2 pl-2" aria-label="Publish" />
                      <th className="py-2 pr-4">{t.fields.find((f) => f.name === t.titleColumn)?.label ?? "Entry"}</th>
                      <th className="w-32 py-2 pr-4">Status</th>
                      <th className="w-64 py-2 pr-4">Publication status</th>
                      <th className="w-10 py-2" aria-label="Edit" />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => {
                      const d = String(r.document_id);
                      const s = statuses[i]!;
                      const label = String(r[t.titleColumn] ?? "") || "Untitled";
                      return (
                        <tr key={d} className="border-b border-neutral-150 last:border-b-0">
                          <td className="py-2 pl-2">
                            <input
                              type="checkbox"
                              aria-label={`Publish ${label}`}
                              disabled={!checks || s.kind === "problem"}
                              checked={chosen.includes(d)}
                              onChange={() => setTicked((tk) => (tk ?? []).includes(d) ? (tk ?? []).filter((x) => x !== d) : [...(tk ?? []), d])}
                              className="h-4 w-4 accent-primary-600"
                            />
                          </td>
                          <td className="max-w-0 truncate py-2 pr-4 font-semibold text-neutral-800" title={label}>{label}</td>
                          <td className="py-2 pr-4"><StatusBadge status={r.status} /></td>
                          <td className="py-2 pr-4">
                            {!checks ? <span className="text-neutral-500">Checking…</span> : s.kind === "problem" ? (
                              <span className="flex items-start gap-2 text-red-600"><CircleX size={14} className="mt-0.5 shrink-0" /> {s.text}</span>
                            ) : (
                              <span className="flex items-center gap-2 text-[#2f6846]"><CircleCheck size={14} className="shrink-0" /> {s.text}</span>
                            )}
                          </td>
                          <td className="py-2">
                            <Tip label="Edit (opens a new tab)">
                              <a
                                href={editPath(t, d, locale)}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Edit ${label}`}
                                className="flex h-7 w-7 items-center justify-center rounded text-neutral-600 hover:bg-neutral-150"
                              >
                                <Pencil size={14} />
                              </a>
                            </Tip>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-neutral-150 bg-neutral-100 px-6 py-3">
              <Dialog.CloseTrigger className="rounded border border-neutral-200 bg-neutral-0 px-4 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500">
                Cancel
              </Dialog.CloseTrigger>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setError(null); void check(); }}
                  className="flex items-center gap-2 rounded border border-neutral-200 bg-neutral-0 px-4 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500"
                >
                  <RefreshCw size={14} /> Refresh
                </button>
                <button
                  type="button"
                  disabled={!checks || chosen.length === 0}
                  onClick={() => setConfirming(true)}
                  className="rounded bg-primary-600 px-4 py-1.5 font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Publish
                </button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
});

/** Bulk unpublish: a confirm, then one unpublish_entries run (never-published entries are skipped). */
export function BulkUnpublishDialog({
  t, locale, documentIds, onClose, onUnpublished,
}: {
  t: ContentType; locale: string; documentIds: string[];
  onClose: () => void; onUnpublished: (n: number) => void;
}) {
  const db = useDb();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = documentIds.length;
  async function confirm() {
    setPending(true);
    setError(null);
    const o = await db.run.unpublish_entries.start({ type: t.key, document_ids: documentIds, ...(t.localized ? { locale } : {}) }).done;
    setPending(false);
    if (!o.ok) { setError(refusalText(o.error.message)); return; }
    onUnpublished((o.value as { unpublished: number }).unpublished);
  }
  return (
    <ConfirmShell pending={pending} error={error} pendingLabel="Unpublishing…" confirmLabel="Unpublish" onCancel={onClose} onConfirm={() => { void confirm(); }}>
      <Dialog.Description>
        Unpublish {n === 1 ? "this entry" : `these ${n} entries`}? They stay as drafts.
      </Dialog.Description>
    </ConfirmShell>
  );
}

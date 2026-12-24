import { Dialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { observer } from "@vantage-ui/client/react";
import { CircleCheck, CircleX, RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { ContentType } from "../contentTypes";
import { useDb, type ContentRow } from "../db";
import { useLocales } from "../locales";
import { ConfirmShell } from "./edit/publish";
import { refusalText } from "./edit/form";
import { showToast } from "./Toaster";
import { StatusBadge } from "./ui";

/*
 * Publish / Unpublish Multiple Locales (Strapi's BulkLocaleAction, chunk 07): one document's
 * locales in a table; check_publish (with `locales`) reports each locale's first problem before
 * anything is sent; one publish_entries / unpublish_entries run with the ticked locales, all or
 * nothing. Spec: agents/chunks/07-translations/notes/multi-locale-publish.md.
 */

type Check = { locale: string; problem: string | null };

export const BulkLocaleDialog = observer(({
  t, documentId, current, versions, mode, onClose,
}: {
  t: ContentType; documentId: string; current: string; versions: readonly ContentRow[];
  mode: "publish" | "unpublish"; onClose: () => void;
}) => {
  const db = useDb();
  const { name } = useLocales();
  // The document's locales, the open one first; statuses live from the rows.
  const rows = [...versions.filter((v) => v.locale === current), ...versions.filter((v) => v.locale !== current)];
  const codes = rows.map((r) => String(r.locale));
  const [checks, setChecks] = useState<Record<string, Check> | null>(mode === "unpublish" ? {} : null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const actionable = (r: ContentRow) => {
    const s = String(r.status ?? "");
    if (mode === "unpublish") return s !== "draft";
    return s !== "published" && !checks?.[String(r.locale)]?.problem;
  };

  async function check() {
    setCheckError(null);
    if (mode === "unpublish") { setTicked((p) => p ?? codes.filter((c) => c === current && actionable(rows[0]!))); return; }
    const o = await db.run.check_publish.start({ type: t.key, document_ids: [documentId], locales: codes }).done;
    if (!o.ok) { setCheckError(refusalText(o.error.message)); return; }
    const map = Object.fromEntries((o.value as { entries: Check[] }).entries.map((e) => [e.locale, e]));
    setChecks(map);
    setTicked((prev) => codes.filter((c) => {
      const r = rows.find((x) => x.locale === c)!;
      const ok = String(r.status ?? "") !== "published" && !map[c]?.problem;
      return ok && (prev === null ? c === current : prev.includes(c));
    }));
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void check(); }, []);

  const chosen = (ticked ?? []).filter((c) => codes.includes(c) && actionable(rows.find((r) => r.locale === c)!));

  // Chunk 03: the ticked locales' related entries without a published version
  // (count_draft_relations with `locales`; consistency.md "Publish"), the same line as the
  // other publish paths, counted again as the ticks change. A failed count shows nothing.
  const [draftRelations, setDraftRelations] = useState<number | null>(null);
  const chosenKey = chosen.join(",");
  useEffect(() => {
    if (mode !== "publish" || chosen.length === 0) { setDraftRelations(null); return; }
    let live = true;
    void db.run.count_draft_relations.start({ type: t.key, document_ids: [documentId], locales: chosen }).done.then((o) => {
      if (live) setDraftRelations(o.ok ? Number((o.value as { count?: number } | undefined)?.count ?? 0) : 0);
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, chosenKey]);
  const n = draftRelations ?? 0;

  async function go() {
    setPending(true);
    setError(null);
    const args = { type: t.key, document_ids: [documentId], locales: chosen };
    const o = mode === "publish" ? await db.run.publish_entries.start(args).done : await db.run.unpublish_entries.start(args).done;
    setPending(false);
    setConfirming(false);
    if (!o.ok) {
      // A locale changed meanwhile: nothing was written; say why and check again.
      setError(refusalText(o.error.message));
      void check();
      return;
    }
    const n = chosen.length;
    onClose();
    showToast(`${mode === "publish" ? "Published" : "Unpublished"} ${n} ${n === 1 ? "locale" : "locales"}`);
  }

  if (confirming) {
    return (
      <ConfirmShell pending={pending} error={null} pendingLabel="Unpublishing…" confirmLabel="Unpublish" onCancel={() => setConfirming(false)} onConfirm={() => { void go(); }}>
        <Dialog.Description>Unpublish {chosen.length} {chosen.length === 1 ? "locale" : "locales"}? They stay as drafts.</Dialog.Description>
      </ConfirmShell>
    );
  }

  const title = mode === "publish" ? "Publish Multiple Locales" : "Unpublish Multiple Locales";
  return (
    <Dialog.Root open onOpenChange={(d) => !d.open && onClose()}>
      <Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
        <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <Dialog.Content className="flex max-h-[calc(100vh-2rem)] w-[46rem] max-w-full flex-col rounded-md bg-neutral-0 shadow-xl">
            <div className="flex items-center justify-between border-b border-neutral-150 px-6 py-4">
              <Dialog.Title className="font-semibold text-neutral-800">{title}</Dialog.Title>
              <Dialog.CloseTrigger aria-label="Close" className="rounded p-1 text-neutral-500 hover:bg-neutral-100"><X size={16} /></Dialog.CloseTrigger>
            </div>
            <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-5">
              {checkError && <p role="alert" className="text-sm text-red-600">{checkError}</p>}
              {error && <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">Nothing was {mode === "publish" ? "published" : "unpublished"}: {error}</p>}
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr className="border-b border-neutral-150 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                    <th className="w-10 py-2 pl-2" aria-label="Select" />
                    <th className="py-2 pr-4">Name</th>
                    <th className="w-32 py-2 pr-4">Status</th>
                    {mode === "publish" && <th className="w-72 py-2 pr-4">Publication Status</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const c = String(r.locale);
                    const can = actionable(r);
                    const s = String(r.status ?? "");
                    const problem = checks?.[c]?.problem;
                    return (
                      <tr key={c} className="border-b border-neutral-150 last:border-b-0">
                        <td className="py-2 pl-2">
                          <input
                            type="checkbox"
                            aria-label={`${mode === "publish" ? "Publish" : "Unpublish"} ${name(c)}`}
                            disabled={!checks || !can}
                            checked={chosen.includes(c)}
                            onChange={() => setTicked((tk) => (tk ?? []).includes(c) ? (tk ?? []).filter((x) => x !== c) : [...(tk ?? []), c])}
                            className="h-4 w-4 accent-primary-600"
                          />
                        </td>
                        <td className="py-2 pr-4 font-semibold text-neutral-800">{name(c)}</td>
                        <td className="py-2 pr-4"><StatusBadge status={r.status} /></td>
                        {mode === "publish" && (
                          <td className="py-2 pr-4">
                            {!checks ? <span className="text-neutral-500">Checking…</span>
                              : problem ? <span className="flex items-start gap-2 text-red-600"><CircleX size={14} className="mt-0.5 shrink-0" /> {problem}</span>
                              : s === "published" ? <span className="text-neutral-600">Already published</span>
                              : <span className="flex items-center gap-2 text-[#2f6846]"><CircleCheck size={14} className="shrink-0" /> Ready to publish</span>}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {mode === "publish" && n > 0 && (
                <p role="status" className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-neutral-800">
                  {chosen.length === 1 ? "This entry is" : "These locales are"} related to {n === 1 ? "1 draft entry" : `${n} draft entries`}.{" "}
                  {n === 1 ? "It will appear on the live site once that entry is published." : "They will appear on the live site once those entries are published."}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-neutral-150 bg-neutral-100 px-6 py-3">
              <Dialog.CloseTrigger className="rounded border border-neutral-200 bg-neutral-0 px-4 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500">Cancel</Dialog.CloseTrigger>
              <div className="flex gap-2">
                {mode === "publish" && (
                  <button type="button" onClick={() => { setError(null); void check(); }} className="flex items-center gap-2 rounded border border-neutral-200 bg-neutral-0 px-4 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500">
                    <RefreshCw size={14} /> Refresh
                  </button>
                )}
                <button
                  type="button"
                  disabled={!checks || chosen.length === 0 || pending}
                  onClick={() => (mode === "publish" ? void go() : setConfirming(true))}
                  className={`rounded px-4 py-1.5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${mode === "publish" ? "bg-primary-600 hover:bg-primary-700" : "bg-red-600 hover:bg-red-700"}`}
                >
                  {pending ? (mode === "publish" ? "Publishing…" : "Unpublishing…") : mode === "publish" ? "Publish" : "Unpublish"}
                </button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
});

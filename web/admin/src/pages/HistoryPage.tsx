import { observer, useCollection, useWindow } from "@vantage-ui/client/react";
import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { editPath, findType, type ContentType } from "../contentTypes";
import { entityOf, useDb, type ContentRow } from "../db";
import { GONE, historyPath, historySubtitle, missingRelationsText, versionDate, type Preview, type VersionRow } from "../history";
import { useLocales } from "../locales";
import { useRecordActionsOf } from "../person";
import { NoPermissions } from "../components/NoPermissions";
import { refusalText } from "../components/edit/form";
import { showToast } from "../components/Toaster";
import { LocalePicker } from "../components/ui";
import {
  EmptyHistory, HistoryHeader, HistoryLayout, HistoryNotice, PreviewPane, RestoreDialog, VersionsList,
} from "../components/history";
import { EditSkeleton } from "./EditView";

/*
 * The History page (chunk 13): one entry × locale's versions, newest first and live, the
 * selected one previewed read-only (version_preview), and Restore (restore_version) for whoever
 * may save the entry (record_actions' save_entry). The URL holds the locale and the version.
 * Spec: agents/chunks/13-content-history/notes/history-page.md, restore.md; mockups/history.html
 */

const PAGE = 30;

/** `/content-manager/collection-types/:type/:documentId/history` and `/single-types/:type/history`. */
export function HistoryPage() {
  const { type, documentId } = useParams();
  const [params] = useSearchParams();
  const t = findType(type);
  const { defaultCode } = useLocales();
  if (!t) return <Navigate to="/content-manager" replace />;
  if (t.kind === "collection" && !documentId) return <Navigate to={`/content-manager/collection-types/${t.key}`} replace />;
  const locale = t.localized ? params.get("locale") ?? defaultCode : defaultCode;
  return <HistoryScreen key={`${t.key}|${documentId ?? ""}|${locale}`} t={t} documentId={documentId ?? null} locale={locale} />;
}

const HistoryScreen = observer(({ t, documentId, locale }: { t: ContentType; documentId: string | null; locale: string }) => {
  const db = useDb();
  // The entry's draft row (or only row) in this locale: the title, the status the restore dialog
  // words, the 403 state when this person can't read it, and record_actions' save_entry.
  const where: Record<string, unknown> = { is_list_row: true };
  if (documentId) where.document_id = documentId;
  if (t.localized) where.locale = locale;
  const { items, loadState, error } = useCollection<ContentRow>(entityOf(db, t.entity).where(where));
  const entry = items[0];
  if (error) return <div className="px-10 py-8"><p role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-2 text-red-700">{error}</p></div>;
  if (!entry) {
    if (loadState !== "complete" && loadState !== "partial") return <div className="px-10 py-8"><EditSkeleton /></div>;
    // Deleted, another person's entry for a pure author, or a wrong link (09 Q8: one state).
    return <NoPermissions kind="notFound" backTo={t.kind === "single" ? "/content-manager" : `/content-manager/collection-types/${t.key}`} />;
  }
  return <HistoryView t={t} entry={entry} documentId={String(entry.document_id)} locale={locale} />;
});

const HistoryView = observer(({ t, entry, documentId, locale }: { t: ContentType; entry: ContentRow; documentId: string; locale: string }) => {
  const db = useDb();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { name } = useLocales();
  const [count, setCount] = useState(PAGE);
  const [retry, setRetry] = useState(0);

  // The versions, newest first: one live window that grows as the person asks for older ones.
  const vwhere: Record<string, unknown> = { entry_type: t.key, document_id: documentId };
  if (t.localized) vwhere.locale = locale;
  const coll = db.history_versions.where(vwhere).sort("taken_at", "desc");
  const win = useWindow(coll, 0, count);
  const rows = win.items as (VersionRow | undefined)[];
  const newest = rows[0] ?? null;
  const settled = win.settled;
  const more = win.lengthExact ? win.length > rows.length : rows.length >= count;

  // The selected version: the URL's, else the newest (the URL is replaced, as Strapi does).
  const asked = params.get("version");
  const [goneNotice, setGoneNotice] = useState(false);
  const selected = asked ?? newest?.id ?? null;
  useEffect(() => {
    if (!asked && newest) setParams((p) => { p.set("version", newest.id); return p; }, { replace: true });
  }, [asked, newest, setParams]);

  // The dates "Restored from …" names, from the versions loaded (older ones read "an earlier version").
  const restoredDates = useMemo(() => {
    const m: Record<string, string | null> = {};
    for (const r of rows) if (r) m[r.id] = r.taken_at;
    return m;
  }, [rows]);

  // version_preview for the selected version; a gone or hidden one falls back to the newest.
  const [preview, setPreview] = useState<{ id: string; value: Preview | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!selected) return;
    let live = true;
    setPreview(null);
    void db.run.version_preview.start({ version_id: selected }).done.then((o) => {
      if (!live) return;
      if (o.ok) { setPreview({ id: selected, value: o.value as unknown as Preview, error: null }); return; }
      if (o.error.message.includes(GONE) && newest && newest.id !== selected) {
        setGoneNotice(true);
        setParams((p) => { p.set("version", newest.id); return p; }, { replace: true });
        return;
      }
      setPreview({ id: selected, value: null, error: refusalText(o.error.message) });
    });
    return () => { live = false; };
    // A new version arriving (the newest changes) re-reads `current`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, selected, retry, newest?.id]);

  // Restore: whoever may save this entry (record_actions: save_entry), not on the current version.
  const acts = useRecordActionsOf(t.key, String(entry.id));
  const mayEdit = acts !== null && acts.includes("save_entry");
  const current = preview?.value?.current ?? false;
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);

  async function restore() {
    if (!selected) return;
    setPending(true);
    const o = await db.run.restore_version.start({ version_id: selected }).done;
    setPending(false);
    setConfirming(false);
    if (!o.ok) { showToast(refusalText(o.error.message), "error"); return; }
    // Chunk 03: relations whose entries were deleted since couldn't come back; say how many.
    const missing = Number((o.value as { missing_relations?: number } | undefined)?.missing_relations ?? 0);
    showToast(missing > 0 ? `Version restored. ${missingRelationsText(missing)} and couldn't be restored` : "Version restored");
    navigate(editPath(t, documentId, locale));
  }

  const back = () => navigate(editPath(t, documentId, locale));
  const title = String(entry[t.titleColumn] ?? "") || preview?.value?.entry.title || "Untitled";
  const subtitle = historySubtitle(t, title, t.localized ? name(locale) : null);
  const picker = t.localized ? (
    <LocalePicker value={locale} onChange={(v) => navigate(historyPath(t, documentId, v))} />
  ) : null;
  const status = String(entry.status ?? "");

  if (settled && !win.error && rows.length === 0) {
    return (
      <div className="px-10 py-8">
        <HistoryHeader title="Content History" subtitle={subtitle} onBack={back} picker={picker} />
        <div className="mt-6"><EmptyHistory onBack={back} /></div>
      </div>
    );
  }

  const selectedRow = rows.find((r) => r?.id === selected);
  const hint = !mayEdit ? "You can't change this entry" : current ? "This is the current version" : undefined;
  const notice = goneNotice
    ? <HistoryNotice tone="warn">That version is no longer kept. Showing the current one.</HistoryNotice>
    : current ? <HistoryNotice>This is the current version.</HistoryNotice> : null;

  return (
    <>
      <HistoryLayout
        header={
          <HistoryHeader
            title={selectedRow ? versionDate(selectedRow.taken_at) : "Content History"}
            subtitle={subtitle}
            onBack={back}
            picker={picker}
            restore={{ disabled: !mayEdit || current || !preview?.value, hint, onRestore: () => setConfirming(true) }}
          />
        }
        main={
          <PreviewPane
            preview={preview?.id === selected ? preview.value : null}
            loading={!preview || preview.id !== selected}
            error={preview?.id === selected ? preview.error : null}
            onRetry={() => setRetry((n) => n + 1)}
            notice={notice}
          />
        }
        side={
          <VersionsList
            rows={rows}
            loading={!settled}
            selectedId={selected}
            newestId={newest?.id ?? null}
            restoredDates={restoredDates}
            error={win.error ?? null}
            onRetry={() => { void db.reconnect(); }}
            onSelect={(id) => { setGoneNotice(false); setParams((p) => { p.set("version", id); return p; }); }}
            onMore={more && settled ? () => setCount((c) => c + PAGE) : undefined}
          />
        }
      />
      {confirming && (
        <RestoreDialog
          published={status === "published" || status === "modified"}
          missing={preview?.value && preview.value.missing_relations > 0 ? `${missingRelationsText(preview.value.missing_relations)} and won't be restored.` : null}
          pending={pending}
          onCancel={() => setConfirming(false)}
          onConfirm={() => { void restore(); }}
        />
      )}
    </>
  );
});

import { observer, useCollection } from "@vantage-ui/client/react";
import { ExternalLink, Link as LinkIcon, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { useState } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { NoPermissions } from "../components/NoPermissions";
import { showToast } from "../components/Toaster";
import { useUnsavedGuard } from "../components/edit/hooks";
import { UnsavedDialog } from "../components/edit/panels";
import { EditTabs } from "../components/edit/publish";
import { usePreviewTarget } from "../components/preview";
import { SimpleSelect, StatusBadge, Tip } from "../components/ui";
import { editPath, findType, listPath, type ContentType } from "../contentTypes";
import { entityOf, useDb, type ContentRow } from "../db";
import { useLocales } from "../locales";
import { DEVICES, previewPath, previewSrc, type Device, type PreviewStatus } from "../preview";
import { EditScreen, EditSkeleton } from "./EditView";

/*
 * The preview page (chunk 11): the entry on the site itself, in a frame, beside its edit form.
 * The URL holds the locale and the version, so a copied link opens the same preview. After a save
 * or publish the frame loads the site again: the frontends listen for Strapi's `strapiUpdate`
 * message only from the content API's address, which isn't where this admin runs.
 * Spec: agents/chunks/11-preview/notes/preview.md
 */

/** `/content-manager/collection-types/:type/:documentId/preview` and `/single-types/:type/preview`. */
export function PreviewPage() {
  const { type, documentId } = useParams();
  const [params] = useSearchParams();
  const t = findType(type);
  const { defaultCode } = useLocales();
  if (!t) return <Navigate to="/content-manager" replace />;
  if (t.kind === "collection" && !documentId) return <Navigate to={`/content-manager/collection-types/${t.key}`} replace />;
  const locale = t.localized ? params.get("locale") ?? defaultCode : defaultCode;
  return <PreviewScreen key={`${t.key}|${documentId ?? ""}|${locale}`} t={t} documentId={documentId ?? null} locale={locale} />;
}

const PreviewScreen = observer(({ t, documentId, locale }: { t: ContentType; documentId: string | null; locale: string }) => {
  const db = useDb();
  const [params] = useSearchParams();
  const where: Record<string, unknown> = { is_list_row: true };
  if (documentId) where.document_id = documentId;
  if (t.localized) where.locale = locale;
  const { items, loadState, error } = useCollection<ContentRow>(entityOf(db, t.entity).where(where));
  const entry = items[0];
  if (error) return <div className="px-10 py-8"><p role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-2 text-red-700">{error}</p></div>;
  if (!entry) {
    if (loadState !== "complete" && loadState !== "partial") return <div className="w-full px-10 py-8"><EditSkeleton /></div>;
    return <NoPermissions kind="notFound" backTo={t.kind === "single" ? "/content-manager" : listPath(t, locale, params.get("list"))} />;
  }
  return <PreviewView t={t} entry={entry} documentId={String(entry.document_id)} locale={locale} />;
});

const iconButton = "flex h-8 w-8 items-center justify-center rounded border border-neutral-200 bg-neutral-0 text-neutral-600 hover:border-neutral-500";

const PreviewView = observer(({ t, entry, documentId, locale }: { t: ContentType; entry: ContentRow; documentId: string; locale: string }) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const list = params.get("list");
  const [device, setDevice] = useState<Device>("desktop");
  const [editorOpen, setEditorOpen] = useState(() => window.innerWidth >= 1024);
  const [dirty, setDirty] = useState(false);
  const [saves, setSaves] = useState(0);
  const { blocker, allowNext } = useUnsavedGuard(dirty);

  const state = String(entry.status ?? "");
  const hasPublished = t.draftAndPublish && (state === "published" || state === "modified");
  const asked: PreviewStatus = params.get("status") === "published" ? "published" : "draft";
  const status: PreviewStatus = hasPublished ? asked : "draft";

  const answer = usePreviewTarget(t, documentId, locale, status, `${status}|${saves}`);
  const src = previewSrc(answer?.target ?? null, status);
  // The answer still belongs to the other tab until the new one arrives.
  const current = answer?.stamp.startsWith(`${status}|`) ?? false;

  const title = t.kind === "single" ? t.displayName : String(entry[t.titleColumn] ?? "") || "Untitled";

  // The form keeps its unsaved changes while the other version is shown: nothing to ask.
  function pick(s: PreviewStatus) {
    if (s === status) return;
    if (dirty) allowNext();
    navigate(previewPath(t, documentId, locale, s, list), { replace: true });
  }

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-neutral-100">
      <header className="flex h-12 shrink-0 items-center gap-4 border-b border-neutral-150 bg-neutral-0 px-3">
        <Tip label="Close preview">
          <button type="button" aria-label="Close preview" onClick={() => navigate(editPath(t, documentId, locale, list ?? undefined))}
            className="rounded p-1.5 text-neutral-600 hover:bg-neutral-100">
            <X size={16} />
          </button>
        </Tip>
        <h1 className="max-w-64 truncate font-semibold text-neutral-800" title={title}>{title}</h1>
        {t.draftAndPublish && <StatusBadge status={entry.status} />}
        {t.draftAndPublish && <EditTabs value={status} onChange={pick} published={hasPublished} />}
        <div className="flex-1" />
        <SimpleSelect ariaLabel="Device" value={device} onChange={(d) => setDevice(d as Device)}
          options={(Object.keys(DEVICES) as Device[]).map((d) => ({ value: d, label: DEVICES[d].label }))} />
        <Tip label="Copy preview link">
          <button type="button" aria-label="Copy preview link" className={iconButton}
            onClick={() => { void navigator.clipboard?.writeText(window.location.href); showToast("Copied preview link"); }}>
            <LinkIcon size={14} />
          </button>
        </Tip>
        {src && (
          <Tip label="Open the site in a new tab">
            <a href={src} target="_blank" rel="noopener noreferrer" aria-label="Open the site in a new tab" className={iconButton}>
              <ExternalLink size={14} />
            </a>
          </Tip>
        )}
        <Tip label={editorOpen ? "Close editor" : "Open editor"}>
          <button type="button" aria-label={editorOpen ? "Close editor" : "Open editor"} onClick={() => setEditorOpen(!editorOpen)} className={iconButton}>
            {editorOpen ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
          </button>
        </Tip>
      </header>
      <div className="flex min-h-0 flex-1">
        {/* Hidden, not removed: closing the editor keeps unsaved changes. */}
        <div className={editorOpen ? "w-1/2 max-w-3xl shrink-0 overflow-y-auto border-r border-neutral-150 p-6" : "hidden"}>
          <EditScreen
            t={t}
            documentId={t.kind === "single" ? null : documentId}
            locale={locale}
            embedded={{ onDirtyChange: setDirty, preview: { status, onStatus: pick, onSaved: () => setSaves((n) => n + 1) } }}
          />
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-center overflow-auto bg-neutral-0">
          {!answer || !current ? <p role="status" className="text-neutral-600">Loading the preview…</p>
            : src ? (
              // A new key mounts a new frame: changing `src` would add a step to the browser's Back.
              <iframe key={`${src}|${answer.stamp}`} src={src} title="Preview" className="border-0"
                style={{ width: DEVICES[device].width, height: DEVICES[device].height }} />
            ) : (
              <p role="alert" className="max-w-md px-6 text-center text-neutral-600">
                {answer.error
                  ?? (answer.target?.state === "no_slug" ? "Add a slug and save to see this entry on the site."
                    : answer.target?.state === "no_page" ? `${t.displayName} has no page of its own on the site.`
                      : answer.target?.state === "off" ? "No site is set up for previews. Ask an administrator."
                        : "The site's preview address isn't a web address. Ask an administrator.")}
              </p>
            )}
        </div>
      </div>
      <UnsavedDialog
        open={blocker.state === "blocked"}
        onCancel={() => { if (blocker.state === "blocked") blocker.reset(); }}
        onConfirm={() => { if (blocker.state === "blocked") blocker.proceed(); }}
      />
    </div>
  );
});

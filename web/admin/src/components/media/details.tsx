import { observer, useCollection, useRecord, useServo } from "@vantage-ui/client/react";
import { Copy, Download, ExternalLink, RefreshCw, Trash2, X } from "lucide-react";
import { forwardRef, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useDb } from "../../db";
import { fullDate, shortDate } from "../../format";
import { refusalText } from "../edit/form";
import { showToast } from "../Toaster";
import { SimpleSelect } from "../ui";
import {
  acceptsText, extLabel, formatBytes, formatsOf, kindOf, previewOf, splitName, uploads, useUploads, type FileRow, type FolderRow,
} from "../../media";
import { DeleteMediaDialog, UsageLinks, folderPath, type UsageRow } from "./dialogs";
import { KindIcon, MediaModal, btn, btnDanger, btnPrimary, inputCls, type MediaRights } from "./parts";
import { UploadRows } from "./uploads";

/* File details (chunk 08, mockup file-details.html): the right-side panel of the library, also
 * opened from a media field's "Edit details". Preview, facts, the editable details (name, alt
 * text, caption, folder; saved with Save), where it is used, the sizes made, Replace, Download,
 * Copy link, Delete (off while used, Q4). */

export async function copyLink(url: string | null) {
  if (!url) return;
  try { await navigator.clipboard.writeText(url); showToast("Link copied to the clipboard"); }
  catch { showToast("Couldn't copy the link", "error"); }
}

const TYPE_WORDS: Record<string, string> = { image: "image", video: "video", audio: "audio", file: "document" };

export const FileDetails = observer(({ fileId, rights, onClose, onPrev, onNext, accepts, onDeleted }: {
  fileId: string;
  rights: MediaRights;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  /** the kinds a replacement may be (the fields using it); every kind when absent */
  accepts?: string[];
  onDeleted?: () => void;
}) => {
  const db = useDb();
  const ref = useMemo(() => db.files.ref(fileId), [db, fileId]);
  const { value: model, status } = useRecord(ref);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const servo = useServo(model as any) as any;
  const { items: folders } = useCollection(db.folders.sort("path", "asc"));
  const { items: usages } = useCollection(db.file_usages.where({ file_id: Number(fileId) }).sort("entry_title", "asc"));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const panel = useRef<HTMLElement>(null);

  // ←/→ move between files while the panel has the focus and no field is being typed in.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft" && onPrev) { e.preventDefault(); onPrev(); }
      if (e.key === "ArrowRight" && onNext) { e.preventDefault(); onNext(); }
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPrev, onNext, onClose]);

  if (status === "missing") {
    return (
      <Panel ref={panel} title="File details" onClose={onClose}>
        <p className="text-sm text-neutral-600">This file no longer exists.</p>
      </Panel>
    );
  }
  if (!model) {
    return <Panel ref={panel} title="File details" onClose={onClose}><div className="h-48 animate-pulse rounded bg-neutral-100" /></Panel>;
  }
  const f = model as unknown as FileRow;
  const editable = rights.mayEdit(f);
  const name = String(servo.name ?? "");
  const { ext } = splitName(String(f.name ?? ""));
  const fieldBase = splitName(name).ext === ext ? splitName(name).base : name;
  const preview = previewOf(f);
  const kind = kindOf(f.mime);
  const used = (f.use_count ?? 0) > 0;
  const fm = formatsOf(f);
  const missingMeta = !f.alternative_text && !f.caption;
  const folderOptions = [{ value: "home", label: "Home" }, ...folders.map((x) => ({ value: x.id, label: folderPath(folders as unknown as FolderRow[], Number(x.id)) }))];

  async function save() {
    setBusy(true);
    setError(null);
    const r = await servo.$flash();
    setBusy(false);
    if (!r.ok) { setError(refusalText(r.error.message)); return; }
    showToast("File updated");
  }

  return (
    <Panel ref={panel} title="File details" onClose={onClose} chip={editable ? null : "Read only"}>
      <div className="flex flex-col gap-4">
        <div className="flex h-48 items-center justify-center overflow-hidden rounded border border-neutral-150 bg-[repeating-conic-gradient(#f0f0f5_0_25%,#fff_0_50%)] bg-[length:16px_16px]">
          {preview ? <img src={preview} alt={f.alternative_text ?? ""} className="max-h-full max-w-full object-contain" />
            : kind === "video" && f.url ? <video controls src={f.url} className="max-h-full max-w-full" />
              : kind === "audio" && f.url ? <audio controls src={f.url} className="w-11/12" />
                : (
                  <div className="flex flex-col items-center gap-2">
                    <KindIcon mime={f.mime} size={36} />
                    {f.url && <a href={f.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline"><ExternalLink size={12} /> {extLabel(f)} · Open</a>}
                  </div>
                )}
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded bg-neutral-100 px-3 py-2.5 text-xs">
          <Fact k="Size" v={formatBytes(f.size_bytes)} />
          {f.width && f.height ? <Fact k="Dimensions" v={`${f.width} × ${f.height}`} /> : null}
          <Fact k="Type" v={`${extLabel(f)} ${TYPE_WORDS[kind]}${f.ext ? ` (${f.ext})` : ""}`} />
          <Fact k="Uploaded" v={`${shortDate(f.created_at)}${f["created_by.name"] ? ` by ${f["created_by.name"]}` : ""}`} title={fullDate(f.created_at)} />
          <Fact k="Last updated" v={shortDate(f.updated_at)} title={fullDate(f.updated_at)} />
          <Fact k="Asset ID" v={String(f.id)} />
        </dl>

        {missingMeta && editable && (
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">This asset is missing metadata (caption or alternative text).</p>
        )}

        {editable ? (
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-neutral-800">File name</span>
              <span className="flex items-stretch">
                <input value={fieldBase} onChange={(e) => { servo.name = e.target.value + ext; setError(null); }}
                  className={`${inputCls} rounded-r-none ${error ? "!border-red-600" : ""}`} aria-invalid={Boolean(error)} />
                {ext && <span className="flex items-center rounded-r border border-l-0 border-neutral-200 bg-neutral-100 px-2 text-neutral-600">{ext}</span>}
              </span>
              {error ? <span role="alert" className="text-xs text-red-600">{error}</span>
                : <span className="text-xs text-neutral-600">The extension can't be changed here.</span>}
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-neutral-800">Alternative text</span>
              <input value={String(servo.alternative_text ?? "")} onChange={(e) => { servo.alternative_text = e.target.value === "" ? null : e.target.value; }} className={inputCls} />
              <span className="text-xs text-neutral-600">This text will be displayed if the asset can't be shown.</span>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-neutral-800">Caption</span>
              <input value={String(servo.caption ?? "")} onChange={(e) => { servo.caption = e.target.value === "" ? null : e.target.value; }} className={inputCls} />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-neutral-800">Location</span>
              <div className="[&>div]:w-full">
                <SimpleSelect ariaLabel="Location" value={servo.folder_id === null || servo.folder_id === undefined ? "home" : String(servo.folder_id)}
                  onChange={(v) => { servo.folder_id = v === "home" ? null : Number(v); }} options={folderOptions} className="w-full" />
              </div>
            </div>
          </form>
        ) : (
          <dl className="flex flex-col gap-2 text-sm">
            <Fact k="File name" v={f.name ?? ""} />
            <Fact k="Alternative text" v={f.alternative_text ?? "—"} />
            <Fact k="Caption" v={f.caption ?? "—"} />
            <Fact k="Location" v={folderPath(folders as unknown as FolderRow[], f.folder_id)} />
            <p className="text-xs text-neutral-600">Only its uploader or an editor can change this file.</p>
          </dl>
        )}

        <section className="flex flex-col gap-1">
          <h3 className="text-xs font-semibold text-neutral-800">Used in {usages.length ? `(${f.use_count ?? usages.length})` : ""}</h3>
          {used ? <UsageLinks items={usages as unknown as UsageRow[]} /> : <p className="text-xs text-neutral-600">Not used anywhere.</p>}
          {used && usages.length < (f.use_count ?? 0) && (
            <p className="text-xs text-neutral-600">
              {usages.length ? "and " : ""}{(f.use_count ?? 0) - usages.length} entr{(f.use_count ?? 0) - usages.length === 1 ? "y" : "ies"} you can't open
            </p>
          )}
        </section>

        {Object.keys(fm).length > 0 && (
          <section className="flex flex-col gap-1">
            <h3 className="text-xs font-semibold text-neutral-800">Sizes made</h3>
            <ul className="text-xs text-neutral-700">
              {["thumbnail", "small", "medium", "large"].map((k) => [k, fm[k]] as const).filter(([, x]) => x).map(([k, x]) => (
                <li key={k} className="flex justify-between gap-3">
                  <a href={x!.url} target="_blank" rel="noreferrer" className="text-primary-600 hover:underline">{k}</a>
                  <span className="tabular-nums text-neutral-600">{x!.width} × {x!.height} · {formatBytes(x!.sizeInBytes)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex flex-wrap gap-2 border-t border-neutral-150 pt-3">
          {editable && <button type="button" className={btnPrimary} disabled={busy || !servo.$isDirty} onClick={() => void save()}>Save</button>}
          {editable && <button type="button" className={btn} onClick={() => setReplacing(true)}><RefreshCw size={14} /> Replace file</button>}
          {f.url && <a href={f.url} target="_blank" rel="noreferrer" download={f.name ?? undefined} className={btn}><Download size={14} /> Download</a>}
          <button type="button" className={btn} onClick={() => void copyLink(f.url)}><Copy size={14} /> Copy link</button>
          {rights.mayDelete(f) && (
            <span className="flex flex-col">
              <button type="button" className={btnDanger} disabled={used} title={used ? "This file is used; remove it from its entries first" : undefined} onClick={() => setDeleting(true)}>
                <Trash2 size={14} /> Delete
              </button>
            </span>
          )}
        </div>
        {used && rights.mayDelete(f) && <p className="text-xs text-neutral-600">Delete is off while the file is used. Remove it from its entries first.</p>}
      </div>
      {replacing && <ReplaceDialog file={f} accepts={accepts} usedIn={f.use_count ?? 0} onClose={() => setReplacing(false)} />}
      {deleting && <DeleteMediaDialog files={[f]} folders={[]} onClose={(d) => { setDeleting(false); if (d) { showToast("File deleted"); onDeleted?.(); onClose(); } }} />}
    </Panel>
  );
});

function Fact({ k, v, title }: { k: string; v: string; title?: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-[11px] font-semibold uppercase text-neutral-500">{k}</dt>
      <dd className="truncate text-neutral-800" title={title ?? v}>{v}</dd>
    </div>
  );
}

const Panel = forwardRef<HTMLElement, { title: string; onClose: () => void; children: ReactNode; chip?: string | null }>(
  ({ title, onClose, children, chip }, ref) => (
    <aside ref={ref} aria-label={title} className="flex h-full w-[22rem] shrink-0 flex-col border-l border-neutral-150 bg-neutral-0">
      <div className="flex items-center justify-between gap-2 border-b border-neutral-150 px-4 py-3">
        <h2 className="font-semibold text-neutral-800">{title}</h2>
        <span className="flex items-center gap-2">
          {chip && <span className="rounded bg-neutral-100 px-2 py-0.5 text-xs font-semibold text-neutral-600">{chip}</span>}
          <button type="button" aria-label="Close" onClick={onClose} className="flex h-7 w-7 items-center justify-center rounded text-neutral-600 hover:bg-neutral-100"><X size={16} /></button>
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">{children}</div>
    </aside>
  ),
);

/** Replace this media file?: confirm, choose the file, its upload row; the file keeps every use. */
function ReplaceDialog({ file, accepts, usedIn, onClose }: { file: FileRow; accepts?: string[]; usedIn: number; onClose: () => void }) {
  const all = useUploads();
  const [ids, setIds] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const kinds = accepts && accepts.length ? accepts : null;
  const rows = all.filter((i) => ids.includes(i.id));
  const done = rows.some((r) => r.phase === "done");
  useEffect(() => (ids.length ? uploads.hold() : undefined), [ids.length]);
  useEffect(() => { if (done) showToast("File replaced."); }, [done]);
  function pick(files: File[]) {
    const fl = files[0];
    if (!fl) return;
    const { ids: added } = uploads.add([fl], { folderId: file.folder_id, replaceOf: Number(file.id) });
    setIds(added);
  }
  return (
    <MediaModal
      title="Replace this media file?"
      onClose={onClose}
      role="alertdialog"
      footer={
        <>
          <button type="button" className={btn} onClick={onClose}>{done ? "Close" : "Cancel"}</button>
          {!rows.length && <button type="button" className={btnPrimary} onClick={() => input.current?.click()}>Choose file…</button>}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p>Current content will be permanently replaced. The new file shows everywhere {file.name} is used{usedIn ? ` (${usedIn} entr${usedIn === 1 ? "y" : "ies"})` : ""}, with a new address.</p>
        {kinds && <p className="text-xs text-neutral-600">Accepted here: {acceptsText(kinds)}.</p>}
        <input ref={input} type="file" className="sr-only" aria-label="Choose the new file"
          accept={kinds && !kinds.includes("file") ? kinds.map((k) => `${k}/*`).join(",") : undefined}
          onChange={(e) => { pick([...(e.target.files ?? [])]); e.target.value = ""; }} />
        <UploadRows items={rows} />
      </div>
    </MediaModal>
  );
}

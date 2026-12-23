import { ChevronDown, ChevronUp, CloudUpload, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { activeUploads, formatBytes, uploadLine, uploads, useUploads, type UploadItem } from "../../media";
import { MediaModal, btn, btnPrimary } from "./parts";

/* Uploads (chunk 08, mockup upload.html): the Upload dialog (pick or drop, into the folder being
 * viewed), its rows with progress, cancel and retry, and the tray at the bottom right while
 * uploads go on after the dialog closed. The work itself is media.ts's upload store. */

/** "Images, videos, audio, PDFs and documents · up to 20 MB each" */
export const UPLOAD_HINT_KINDS = "Images, videos, audio, PDFs and documents";

/** One row per upload: name, its state or progress, Cancel / Retry. */
export function UploadRows({ items }: { items: UploadItem[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-col divide-y divide-neutral-150 rounded border border-neutral-150">
      {items.map((i) => {
        const failed = i.phase === "failed" || i.phase === "cancelled";
        const running = i.phase === "uploading" || i.phase === "queued" || i.phase === "confirming";
        return (
          <li key={i.id} className="flex flex-col gap-1 px-3 py-2">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-sm font-semibold text-neutral-800" title={i.name}>{i.name}</span>
              <span className="flex shrink-0 items-center gap-2">
                <span className={`text-xs ${failed ? "text-red-600" : i.phase === "done" ? "text-green-700" : "text-neutral-600"}`}>
                  {i.phase === "failed" ? "Upload failed" : uploadLine(i)}
                </span>
                {running && (
                  <button type="button" onClick={() => uploads.cancel(i.id)} className="text-xs font-semibold text-primary-600 hover:underline">Cancel</button>
                )}
                {failed && i.phase !== "cancelled" && (
                  <button type="button" onClick={() => uploads.retry(i.id)} aria-label={`Retry ${i.name}`} className="text-primary-600 hover:text-primary-700">
                    <RotateCcw size={13} />
                  </button>
                )}
              </span>
            </div>
            {i.phase === "failed" && i.error && <span role="alert" className="text-xs text-red-600">{i.error}</span>}
            {(i.phase === "uploading" || i.phase === "confirming") && (
              <div className="h-1 overflow-hidden rounded bg-neutral-150" aria-hidden>
                <div className={`h-full bg-primary-600 ${i.phase === "confirming" ? "animate-pulse" : ""}`} style={{ width: `${Math.round(i.progress * 100)}%` }} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** A drop zone with "Browse files"; calls onFiles with what was picked or dropped. */
export function DropZone({ onFiles, accept, hint, multiple = true, compact = false }: {
  onFiles: (files: File[]) => void;
  accept?: string;
  hint: string;
  multiple?: boolean;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const files = [...e.dataTransfer.files];
        if (files.length) onFiles(multiple ? files : files.slice(0, 1));
      }}
      className={`flex flex-col items-center justify-center gap-2 rounded border-2 border-dashed text-center ${compact ? "px-4 py-5" : "px-6 py-10"} ${
        over ? "border-primary-600 bg-primary-100" : "border-neutral-200 bg-neutral-100"
      }`}
    >
      <CloudUpload size={compact ? 22 : 30} className="text-primary-600" aria-hidden />
      <p className="text-sm text-neutral-800">
        Drag &amp; drop {multiple ? "files" : "a file"} here, or{" "}
        <button type="button" onClick={() => input.current?.click()} className="font-semibold text-primary-600 hover:underline">Browse files</button>
      </p>
      <p className="text-xs text-neutral-600">{hint}</p>
      <input
        ref={input}
        type="file"
        multiple={multiple}
        accept={accept}
        className="sr-only"
        aria-label="Choose files to upload"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </div>
  );
}

/**
 * Upload from device into `folder`: the drop zone, then the rows of this dialog's uploads.
 * Closing it lets the uploads go on (the tray). `maxMb` is the size limit's words.
 */
export function UploadDialog({ folderId, folderName, maxMb, onClose }: {
  folderId: number | null;
  folderName: string;
  maxMb: number;
  onClose: () => void;
}) {
  const all = useUploads();
  const [mine, setMine] = useState<Set<string>>(new Set());
  useEffect(() => uploads.hold(), []);
  const items = all.filter((i) => mine.has(i.id));
  const running = activeUploads(items).length;
  const done = items.filter((i) => i.phase === "done").length;
  const failed = items.filter((i) => i.phase === "failed").length;
  const title = items.length === 0 ? `Upload to ${folderName}`
    : running > 0 ? `Uploading ${items.length} item${items.length === 1 ? "" : "s"}`
      : failed > 0 ? `${done} uploaded, ${failed} failed` : "Upload successful!";

  function add(files: File[]) {
    const { ids } = uploads.add(files, { folderId });
    setMine((m) => new Set([...m, ...ids]));
  }

  return (
    <MediaModal
      title={title}
      onClose={onClose}
      width="w-[34rem]"
      footer={
        <>
          {running > 0 ? (
            <button type="button" className={btn} onClick={() => { for (const i of items) uploads.cancel(i.id); }}>Cancel all</button>
          ) : (
            <button type="button" className={btn} onClick={onClose}>Cancel</button>
          )}
          {items.length > 0 && running === 0 && (
            <button type="button" className={btnPrimary} onClick={() => { uploads.clearFinished(); onClose(); }}>Done</button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <DropZone onFiles={add} hint={`${UPLOAD_HINT_KINDS} · up to ${maxMb} MB each`} compact={items.length > 0} />
        <UploadRows items={items} />
        {running > 0 && <p className="text-xs text-neutral-600">You can close this dialog: the uploads go on.</p>}
      </div>
    </MediaModal>
  );
}

/** Uploads still running after their dialog closed: a tray at the bottom right of every page. */
export function UploadTray() {
  const all = useUploads();
  const held = useSyncExternalStore(uploads.subscribe, uploads.getHeld);
  const [open, setOpen] = useState(true);
  const [dismissed, setDismissed] = useState<string>("");
  const running = activeUploads(all);
  const key = all.map((i) => i.id).join(",");
  if (all.length === 0 || dismissed === key || held > 0) return null;
  const doneCount = all.filter((i) => i.phase === "done").length;
  const label = running.length > 0 ? `Uploading ${all.length - running.length + 1} of ${all.length}` : `${doneCount} of ${all.length} uploaded`;
  return (
    <aside aria-label="Uploads" className="fixed bottom-4 right-4 z-30 w-80 rounded-md border border-neutral-150 bg-neutral-0 shadow-lg">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <span className="text-sm font-semibold text-neutral-800">{label}</span>
        <span className="flex items-center gap-1">
          <button type="button" aria-label={open ? "Collapse" : "Expand"} onClick={() => setOpen(!open)} className="rounded p-1 text-neutral-600 hover:bg-neutral-100">
            {open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
          {running.length === 0 && (
            <button type="button" aria-label="Close" onClick={() => { uploads.clearFinished(); setDismissed(key); }} className="rounded p-1 text-neutral-600 hover:bg-neutral-100">
              <X size={14} />
            </button>
          )}
        </span>
      </div>
      {open && <div className="max-h-64 overflow-auto px-3 pb-3"><UploadRows items={all} /></div>}
    </aside>
  );
}

export { formatBytes };

import { observer, useRecord } from "@vantage-ui/client/react";
import { ArrowLeft, ArrowRight, Copy, GripVertical, Pencil, Plus, RefreshCw, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useDb } from "../../db";
import { usePerson } from "../../person";
import { acceptsText, capitalise, kindOf, metaLine, middleTruncate, uploads, useUploads, type FileRow, type Kind } from "../../media";
import { LiveRows, useCtx } from "../edit/components";
import { listKey, type ComponentRule } from "../edit/componentDraft";
import type { FieldRule } from "../edit/fields";
import { FileDetails, copyLink } from "./details";
import { MediaPicker } from "./picker";
import { FileThumb, mediaRights } from "./parts";
import { UploadRows } from "./uploads";

/* Media fields in the edit view (chunk 08, mockup media-field.html): a single field (a file id
 * in a column, saved with the entry's Save) and a multiple one (product Images: rows of a
 * component place, every file shown in order, drag or Move left / right, add at the end). Files
 * dropped on a field upload into Home (Q15) and are chosen once ready. */

export const isMediaListRule = (r: FieldRule): r is FieldRule & { component: string; entity: string; column: string } =>
  r.kind === "media" && Boolean(r.multiple) && Boolean(r.component);

const kindsOf = (rule: FieldRule): Kind[] => (rule.accepts ?? ["image", "file", "video", "audio"]) as Kind[];

/** The card of a chosen file: thumbnail, name, `PNG · 1024×1024 · 123 KB`, alt text or its hint. */
const ChosenCard = observer(({ fileId, actions, compact = false, error }: {
  fileId: string;
  actions?: React.ReactNode;
  compact?: boolean;
  error?: string | null;
}) => {
  const db = useDb();
  const ref = useMemo(() => db.files.ref(fileId), [db, fileId]);
  const { value, status } = useRecord(ref);
  if (status === "missing") {
    return <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">The chosen file no longer exists.{actions}</div>;
  }
  const f = value as unknown as FileRow | undefined;
  if (!f) return <div className={`${compact ? "h-40 w-36" : "h-24"} animate-pulse rounded border border-neutral-150 bg-neutral-100`} />;
  const noAlt = !f.alternative_text && kindOf(f.mime) === "image";
  if (compact) {
    return (
      <div className={`flex w-36 flex-col overflow-hidden rounded border bg-neutral-0 ${error ? "border-red-600" : "border-neutral-150"}`}>
        <FileThumb file={f} className="h-24" />
        <div className="flex flex-col gap-0.5 border-t border-neutral-150 px-2 py-1.5">
          <span className="truncate text-xs font-semibold text-neutral-800" title={f.name ?? ""}>{middleTruncate(f.name ?? "", 20)}</span>
          {actions}
        </div>
      </div>
    );
  }
  return (
    <div className={`flex items-stretch gap-3 rounded border bg-neutral-0 p-2 ${error ? "border-red-600" : "border-neutral-150"}`}>
      <div className="w-28 shrink-0 overflow-hidden rounded border border-neutral-150"><FileThumb file={f} className="h-20" /></div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
        <span className="truncate text-sm font-semibold text-neutral-800" title={f.name ?? ""}>{f.name}</span>
        <span className="text-xs text-neutral-600">{metaLine(f)}</span>
        {f.state !== "ready" ? <span className="text-xs text-amber-700">Still uploading</span>
          : noAlt ? <span className="text-xs text-amber-700">No alternative text: add it in Edit details</span>
            : f.alternative_text ? <span className="truncate text-xs text-neutral-600">Alt: {f.alternative_text}</span> : null}
        {actions && <div className="mt-1 flex flex-wrap gap-1">{actions}</div>}
      </div>
    </div>
  );
});

const chip = "inline-flex items-center gap-1 rounded border border-neutral-200 bg-neutral-0 px-2 py-0.5 text-xs font-semibold text-neutral-800 hover:border-neutral-500";

/** The empty field: a drop zone with "Choose from the library". */
export function EmptyDrop({ kinds, multiple, disabled, error, onPick, onFiles }: {
  kinds: Kind[]; multiple: boolean; disabled?: boolean; error?: boolean; onPick: () => void; onFiles: (f: File[]) => void;
}) {
  const [over, setOver] = useState(false);
  const words = capitalise(acceptsText(kinds));
  const one = kinds.length === 1 ? (kinds[0] === "image" ? "an image" : kinds[0] === "video" ? "a video" : kinds[0] === "audio" ? "an audio file" : "a file") : "a file";
  if (disabled) return <div className="rounded border border-neutral-150 bg-neutral-100 px-3 py-4 text-center text-xs text-neutral-600">No file</div>;
  return (
    <div
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const l = [...e.dataTransfer.files]; if (l.length) onFiles(multiple ? l : l.slice(0, 1)); }}
      className={`flex flex-col items-center gap-1 rounded border-2 border-dashed px-4 py-5 text-center ${over ? "border-primary-600 bg-primary-100" : error ? "border-red-600 bg-red-50" : "border-neutral-200 bg-neutral-100"}`}
    >
      <p className="text-sm text-neutral-800">
        Drop {multiple ? "files" : one} here or{" "}
        <button type="button" onClick={onPick} className="font-semibold text-primary-600 hover:underline">Choose from the library</button>
      </p>
      <p className="text-xs text-neutral-600">{words}</p>
    </div>
  );
}

/** Edit details beside the form: the library's details panel over the page's right edge. */
function DetailsOverlay({ fileId, accepts, onClose }: { fileId: string; accepts: string[]; onClose: () => void }) {
  const rights = mediaRights(usePerson());
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-neutral-900/20" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <FileDetails fileId={fileId} rights={rights} accepts={accepts} onClose={onClose} />
    </div>
  );
}

/** Uploads files dropped on a field into Home; resolves the ids that arrived. */
function useFieldUploads() {
  const all = useUploads();
  const [ids, setIds] = useState<string[]>([]);
  const rows = all.filter((r) => ids.includes(r.id) && r.phase !== "done");
  const start = (files: File[], onReady: (fileId: string) => void) => {
    const { ids: added, done } = uploads.add(files, { folderId: null });
    setIds((x) => [...x, ...added]);
    for (const d of done) void d.then((id) => { if (id) onReady(id); });
  };
  return { rows, start };
}

/** A single media field (article Image, logo Image, SEO › Meta image, …). */
export function MediaField({ rule, value, onChange, error, disabled }: {
  rule: FieldRule; value: unknown; onChange: (v: unknown) => void; error?: string | null; disabled?: boolean;
}) {
  const kinds = kindsOf(rule);
  const [picking, setPicking] = useState(false);
  const [details, setDetails] = useState(false);
  const { rows, start } = useFieldUploads();
  const id = value === null || value === undefined || value === "" ? null : String(value);
  return (
    <div className="flex flex-col gap-1" role="group" aria-label={rule.label}>
      <span className="flex items-center gap-1 text-xs font-semibold text-neutral-800">
        {rule.label}{rule.required && <span className="text-red-600" aria-hidden>*</span>}
      </span>
      {id ? (
        <ChosenCard fileId={id} error={error} actions={disabled ? undefined : (
          <>
            <button type="button" className={chip} onClick={() => setPicking(true)}><RefreshCw size={12} /> Replace</button>
            <button type="button" className={chip} onClick={() => setDetails(true)}><Pencil size={12} /> Edit details</button>
            <CopyLinkChip fileId={id} />
            <button type="button" className={chip} onClick={() => onChange(null)}><X size={12} /> Remove</button>
          </>
        )} />
      ) : (
        <EmptyDrop kinds={kinds} multiple={false} disabled={disabled} error={Boolean(error)} onPick={() => setPicking(true)}
          onFiles={(f) => start(f, (fid) => onChange(Number(fid)))} />
      )}
      <UploadRows items={rows} />
      {error ? <span role="alert" className="text-xs text-red-600">{error}</span>
        : rule.hint ? <span className="text-xs text-neutral-600">{rule.hint}</span> : null}
      {picking && (
        <MediaPicker title={`Choose ${rule.label}`} accepts={kinds} multiple={false} onClose={() => setPicking(false)}
          onChoose={(ids) => { setPicking(false); if (ids[0]) onChange(Number(ids[0])); }} />
      )}
      {details && id && <DetailsOverlay fileId={id} accepts={kinds} onClose={() => setDetails(false)} />}
    </div>
  );
}

const CopyLinkChip = observer(({ fileId }: { fileId: string }) => {
  const db = useDb();
  const ref = useMemo(() => db.files.ref(fileId), [db, fileId]);
  const { value } = useRecord(ref);
  return <button type="button" className={chip} onClick={() => void copyLink((value as unknown as FileRow | undefined)?.url ?? null)}><Copy size={12} /> Copy link</button>;
});

/** A multiple media field (product Images): its rows in the entry's component draft. */
export const MediaListArea = observer(({ rule, parentKey, parentId }: {
  rule: FieldRule & { component: string; entity: string; column: string };
  parentKey: string;
  parentId: string | null;
}) => {
  const { draft, readOnly, live } = useCtx();
  const comp = { ...rule, kind: "component", single: false, main_field: null } as unknown as ComponentRule;
  const lk = listKey(parentKey, rule.name);
  const keys = draft.keys(lk);
  const kinds = kindsOf(rule);
  const [picking, setPicking] = useState(false);
  const [details, setDetails] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const { rows, start } = useFieldUploads();
  const fileOf = (key: string) => {
    const v = draft.value(key, "file_id");
    return v === null || v === undefined ? null : String(v);
  };
  const add = (fileId: string) => {
    if (keys.some((k) => fileOf(k) === fileId)) return;
    const key = draft.add(parentKey, comp);
    draft.set(key, "file_id", Number(fileId));
  };
  const errs = (k: string) => draft.errorsOf(k);
  const loading = live && parentId !== null && !draft.isLoaded(lk) && keys.length === 0;
  return (
    <section className="flex flex-col gap-1" aria-label={rule.label}>
      {live && parentId !== null && <LiveRows rule={comp} parentKey={parentKey} parentId={parentId} />}
      <span className="text-xs font-semibold text-neutral-800">{rule.label}{keys.length ? ` (${keys.length})` : ""}</span>
      {draft.listError(lk) && <p role="alert" className="text-xs text-red-600">{draft.listError(lk)}</p>}
      {loading ? <div className="h-40 animate-pulse rounded border border-neutral-150 bg-neutral-100" /> : keys.length === 0 ? (
        <EmptyDrop kinds={kinds} multiple disabled={readOnly} onPick={() => setPicking(true)} onFiles={(f) => start(f, add)} />
      ) : (
        <div className="flex flex-wrap items-start gap-3">
          {keys.map((key, i) => {
            const fid = fileOf(key);
            const e = errs(key);
            const msg = e[""] ?? e.file_id ?? null;
            return (
              <div key={key}
                onDragOver={(ev) => { if (dragFrom !== null) ev.preventDefault(); }}
                onDrop={(ev) => { ev.preventDefault(); if (dragFrom !== null) draft.move(lk, dragFrom, i); setDragFrom(null); }}
                className={`flex flex-col gap-1 ${dragFrom === i ? "opacity-50" : ""}`}>
                {fid ? (
                  <ChosenCard compact fileId={fid} error={msg} actions={readOnly ? undefined : (
                    <div className="flex items-center justify-between gap-1">
                      <button type="button" draggable aria-label="Drag" title="Drag to reorder" className="cursor-grab text-neutral-500"
                        onDragStart={(ev) => { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", key); setDragFrom(i); }}
                        onDragEnd={() => setDragFrom(null)}>
                        <GripVertical size={14} />
                      </button>
                      <span className="text-[11px] tabular-nums text-neutral-500">{i + 1}</span>
                      <span className="flex items-center gap-0.5">
                        <button type="button" aria-label="Move left" disabled={i === 0} onClick={() => draft.move(lk, i, i - 1)} className="rounded p-0.5 text-neutral-600 hover:bg-neutral-100 disabled:opacity-30"><ArrowLeft size={12} /></button>
                        <button type="button" aria-label="Move right" disabled={i === keys.length - 1} onClick={() => draft.move(lk, i, i + 1)} className="rounded p-0.5 text-neutral-600 hover:bg-neutral-100 disabled:opacity-30"><ArrowRight size={12} /></button>
                        <button type="button" aria-label="Edit details" onClick={() => setDetails(fid)} className="rounded p-0.5 text-neutral-600 hover:bg-neutral-100"><Pencil size={12} /></button>
                        <button type="button" aria-label="Remove" onClick={() => draft.remove(key)} className="rounded p-0.5 text-neutral-600 hover:bg-neutral-100 hover:text-red-600"><X size={12} /></button>
                      </span>
                    </div>
                  )} />
                ) : <div className="h-40 w-36 rounded border border-dashed border-neutral-200" />}
                {msg && <span role="alert" className="w-36 text-xs text-red-600">{msg}</span>}
              </div>
            );
          })}
          {!readOnly && (
            <div
              onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
              onDrop={(e) => { e.preventDefault(); const l = [...e.dataTransfer.files]; if (l.length) start(l, add); }}
              className="flex h-40 w-36 flex-col items-center justify-center gap-1 rounded border-2 border-dashed border-neutral-200 bg-neutral-100 p-2 text-center">
              <button type="button" onClick={() => setPicking(true)} className="inline-flex items-center gap-1 text-sm font-semibold text-primary-600 hover:underline"><Plus size={14} /> Add from library</button>
              <span className="text-[11px] text-neutral-600">or drop files · {capitalise(acceptsText(kinds))}</span>
            </div>
          )}
        </div>
      )}
      <UploadRows items={rows} />
      {picking && (
        <MediaPicker title={`Add assets to ${rule.label}`} accepts={kinds} multiple onClose={() => setPicking(false)}
          onChoose={(ids) => { setPicking(false); for (const id of ids) add(id); }} />
      )}
      {details && <DetailsOverlay fileId={details} accepts={kinds} onClose={() => setDetails(null)} />}
    </section>
  );
});

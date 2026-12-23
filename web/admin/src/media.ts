import { useSyncExternalStore } from "react";
import type { useDb } from "./db";
import { refusalText } from "./components/edit/form";

/*
 * The Media Library (chunk 08) in the browser: what a file row says (its stored public address
 * and Strapi's `formats`), and the uploads: start_upload → one PUT straight to the private
 * bucket (progress from the browser) → confirm_upload (the type found from the bytes, the sizes
 * made, the public copy written). Every picture comes from the row's stored address: no cookie,
 * no media route, no bucket read.
 * Spec: agents/chunks/08-media-library/notes/upload-and-formats.md, library-screens.md
 */

export type Db = ReturnType<typeof useDb>;

/** A file row as the library reads it (entity `files`). */
export type FileRow = {
  id: string;
  name: string | null;
  alternative_text: string | null;
  caption: string | null;
  width: number | null;
  height: number | null;
  formats: string | null;
  ext: string | null;
  mime: string | null;
  size_bytes: string | number | null;
  url: string | null;
  state: string | null;
  error: string | null;
  folder_id: number | null;
  "folder.name"?: string | null;
  created_at: string | null;
  updated_at: string | null;
  created_by_id: string | null;
  "created_by.name"?: string | null;
  kind: string | null;
  use_count: number | null;
  is_used: number | null;
};

export type FolderRow = {
  id: string;
  name: string | null;
  parent_id: number | null;
  path: string | null;
  child_count: number | null;
  file_count: number | null;
  created_by_id: string | null;
};

export type Kind = "image" | "video" | "audio" | "file";
export const KINDS: { kind: Kind; label: string; plural: string }[] = [
  { kind: "image", label: "Images", plural: "images" },
  { kind: "video", label: "Videos", plural: "videos" },
  { kind: "audio", label: "Audio", plural: "audio" },
  { kind: "file", label: "Files", plural: "files" },
];

export function kindOf(mime: string | null | undefined): Kind {
  const m = mime ?? "";
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  return "file";
}

/** "images only", "images, videos and files": a field's kinds in words. */
export function acceptsText(kinds: string[]): string {
  const words = kinds.map((k) => KINDS.find((x) => x.kind === k)?.plural ?? k);
  if (words.length === 1) return `${words[0]} only`;
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}
export const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The `accept` attribute of a file input for the kinds a field takes. */
export function acceptAttr(kinds: string[] | null | undefined): string | undefined {
  if (!kinds || kinds.length === 0 || kinds.includes("file")) return undefined;
  return kinds.map((k) => `${k}/*`).join(",");
}

type Format = { url: string; width: number | null; height: number | null; sizeInBytes: number | null };
export function formatsOf(f: Pick<FileRow, "formats">): Record<string, Format> {
  if (!f.formats) return {};
  try { return JSON.parse(f.formats) as Record<string, Format>; } catch { return {}; }
}

/** Strapi's file object for a row: what an image block of the Blocks editor embeds (full
 *  addresses; the same shape lib/media.rhai strapi_file builds). */
export function strapiFile(f: FileRow & { document_id?: string | null; hash?: string | null; size?: number | string | null; published_at?: string | null }) {
  let formats: unknown = null;
  try { formats = f.formats ? JSON.parse(f.formats) : null; } catch { formats = null; }
  return {
    id: Number(f.id), documentId: f.document_id ?? null, name: f.name, alternativeText: f.alternative_text,
    caption: f.caption, focalPoint: null, width: f.width, height: f.height, formats, hash: f.hash ?? null,
    ext: f.ext, mime: f.mime, size: f.size === null || f.size === undefined ? null : Number(f.size), url: f.url,
    previewUrl: null, provider: "local", provider_metadata: null,
    createdAt: f.created_at, updatedAt: f.updated_at, publishedAt: f.published_at ?? null,
  };
}

/** The smallest picture good for a card: the thumbnail, else the original of a small image. */
export function thumbOf(f: Pick<FileRow, "formats" | "url" | "mime">): string | null {
  if (kindOf(f.mime) !== "image") return null;
  return formatsOf(f).thumbnail?.url ?? f.url;
}

/** A larger preview: large, medium, else the original. */
export function previewOf(f: Pick<FileRow, "formats" | "url" | "mime">): string | null {
  if (kindOf(f.mime) !== "image") return null;
  const fm = formatsOf(f);
  return fm.large?.url ?? fm.medium?.url ?? f.url;
}

export function formatBytes(v: string | number | null | undefined): string {
  const n = typeof v === "string" ? Number(v) : v;
  if (n === null || n === undefined || Number.isNaN(n)) return "";
  if (n < 1000) return `${n} B`;
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)} KB`;
  return `${(n / 1_000_000).toFixed(1)} MB`;
}

/** "PNG", from the extension (".png") or the type. */
export function extLabel(f: Pick<FileRow, "ext" | "mime">): string {
  const e = (f.ext ?? "").replace(/^\./, "");
  if (e) return e.toUpperCase();
  return (f.mime ?? "").split("/")[1]?.toUpperCase() ?? "";
}

/** "PNG · 123 KB · 1024×1024" */
export function metaLine(f: FileRow): string {
  const parts = [extLabel(f), formatBytes(f.size_bytes)];
  if (f.width && f.height) parts.push(`${f.width}×${f.height}`);
  return parts.filter(Boolean).join(" · ");
}

/** A long name shortened in the middle, so its extension stays visible. */
export function middleTruncate(name: string, max = 28): string {
  if (name.length <= max) return name;
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 && name.length - dot <= 6 ? name.slice(dot) : "";
  const base = ext ? name.slice(0, dot) : name;
  const keep = Math.max(4, max - ext.length - 1);
  const head = Math.ceil(keep * 0.6);
  const tail = keep - head;
  return `${base.slice(0, head)}…${tail > 0 ? base.slice(base.length - tail) : ""}${ext}`;
}

/** The name without its extension, and the extension (the details panel edits the first only). */
export function splitName(name: string): { base: string; ext: string } {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return { base: name, ext: "" };
  return { base: name.slice(0, dot), ext: name.slice(dot) };
}

// ---------------------------------------------------------------- uploads

export type UploadPhase = "queued" | "uploading" | "confirming" | "done" | "failed" | "cancelled";
export type UploadItem = {
  id: string;
  name: string;
  size: number;
  folderId: number | null;
  replaceOf: number | null;
  phase: UploadPhase;
  progress: number;
  error: string | null;
  fileId: string | null;
  url: string | null;
};
type Job = { item: UploadItem; file: File; xhr: XMLHttpRequest | null; resolve: (fileId: string | null) => void };

const MAX_PARALLEL = 3;

/**
 * Every upload of the page: the upload dialog, the picker and the media fields share it, and the
 * tray shows it once a dialog closes. Subscribe with useUploads().
 */
class UploadStore {
  private jobs: Job[] = [];
  private listeners = new Set<() => void>();
  private snapshot: UploadItem[] = [];
  private db: Db | null = null;

  bind(db: Db) { this.db = db; }
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  getSnapshot = () => this.snapshot;
  private emit() {
    this.snapshot = this.jobs.map((j) => ({ ...j.item }));
    for (const l of this.listeners) l();
  }
  private set(job: Job, patch: Partial<UploadItem>) { Object.assign(job.item, patch); this.emit(); }

  /** While a dialog shows its own rows, the tray stays hidden. */
  held = 0;
  hold() { this.held += 1; this.emit(); return () => { this.held -= 1; this.emit(); }; }
  getHeld = () => this.held;

  /** Queues files: their row ids, and per file a promise of the new file's id once confirmed
   *  (null when it failed or was cancelled). */
  add(files: File[], opts: { folderId: number | null; replaceOf?: number | null }): { ids: string[]; done: Promise<string | null>[] } {
    const ids: string[] = [];
    const done = files.map((file) => new Promise<string | null>((resolve) => {
      const item: UploadItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, name: file.name, size: file.size,
        folderId: opts.folderId, replaceOf: opts.replaceOf ?? null, phase: "queued", progress: 0,
        error: null, fileId: null, url: null,
      };
      ids.push(item.id);
      this.jobs.push({ item, file, xhr: null, resolve });
    }));
    this.emit();
    this.pump();
    return { ids, done };
  }
  cancel(id: string) {
    const j = this.jobs.find((x) => x.item.id === id);
    if (!j || j.item.phase === "done" || j.item.phase === "failed") return;
    j.xhr?.abort();
    this.set(j, { phase: "cancelled", error: "Cancelled" });
    j.resolve(null);
    this.pump();
  }
  cancelAll() { for (const j of this.jobs) this.cancel(j.item.id); }
  retry(id: string) {
    const j = this.jobs.find((x) => x.item.id === id);
    if (!j || (j.item.phase !== "failed" && j.item.phase !== "cancelled")) return;
    this.set(j, { phase: "queued", progress: 0, error: null });
    this.pump();
  }
  /** Forgets finished rows (Done in the dialog, ✕ on the tray). */
  clearFinished() {
    this.jobs = this.jobs.filter((j) => j.item.phase === "queued" || j.item.phase === "uploading" || j.item.phase === "confirming");
    this.emit();
  }
  private pump() {
    const busy = this.jobs.filter((j) => j.item.phase === "uploading" || j.item.phase === "confirming").length;
    const next = this.jobs.filter((j) => j.item.phase === "queued").slice(0, Math.max(0, MAX_PARALLEL - busy));
    for (const j of next) void this.run(j);
  }
  private async run(job: Job) {
    const db = this.db;
    if (!db) return;
    this.set(job, { phase: "uploading", progress: 0, error: null });
    const fail = (why: string) => { this.set(job, { phase: "failed", error: why }); job.resolve(null); this.pump(); };
    try {
      const contentType = job.file.type || "application/octet-stream";
      const started = await db.run.start_upload.start({
        name: job.file.name, content_type: contentType, size: job.file.size,
        ...(job.item.folderId !== null ? { folder_id: job.item.folderId } : {}),
        ...(job.item.replaceOf !== null ? { replace_of: job.item.replaceOf } : {}),
      }).done;
      if ((job.item.phase as UploadPhase) === "cancelled") return;
      if (!started.ok) return fail(refusalText(started.error.message));
      const s = started.value as { id: number | string; key: string; url: string; method?: string; headers?: Record<string, string> };
      this.set(job, { fileId: String(s.id) });
      const sent = await putFile(s.url, s.method ?? "PUT", s.headers ?? {}, job.file, (p) => this.set(job, { progress: p }), (x) => { job.xhr = x; });
      if ((job.item.phase as UploadPhase) === "cancelled") return;
      if (!sent) return fail("The upload was interrupted; try again");
      this.set(job, { phase: "confirming", progress: 1 });
      const confirmed = await db.run.confirm_upload.start({ key: s.key }).done;
      if (!confirmed.ok) return fail(refusalText(confirmed.error.message));
      const c = confirmed.value as { state: string; url?: string; error?: string };
      if (c.state === "ready") {
        this.set(job, { phase: "done", url: c.url ?? null });
        job.resolve(String(s.id));
        this.pump();
        return;
      }
      if (c.state === "pending") return fail("The file didn't reach the library; try again");
      if (c.state === "dropped") return fail("A newer upload of this file replaced this one");
      return fail(c.error ?? "Upload failed");
    } catch (e) {
      fail(e instanceof Error ? e.message : "Upload failed");
    }
  }
}

export const uploads = new UploadStore();
export const useUploads = () => useSyncExternalStore(uploads.subscribe, uploads.getSnapshot);

/**
 * One PUT of the file to the signed link, with the headers it names (the browser sets
 * Content-Length itself). True when the bytes were sent.
 *
 * A GCS upload link signed by Vantage (`presign_put` with `auth: identity`, a resumable session)
 * accepts the PUT, but its answer carries no CORS header for this page, so the browser reports a
 * network error after sending every byte (FEEDBACK.md). confirm_upload checks the bucket with
 * `head`, so "every byte sent" is enough here: confirm tells whether it arrived whole.
 */
function putFile(url: string, method: string, headers: Record<string, string>, file: File,
  onProgress: (p: number) => void, onXhr: (x: XMLHttpRequest) => void): Promise<boolean> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    onXhr(xhr);
    let sentAll = false;
    xhr.open(method, url);
    for (const [k, v] of Object.entries(headers)) {
      if (/^(content-length|host)$/i.test(k)) continue;
      xhr.setRequestHeader(k, v);
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onProgress(e.loaded / e.total);
        if (e.loaded >= e.total) sentAll = true;
      }
    };
    xhr.upload.onload = () => { sentAll = true; };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(sentAll);
    xhr.onabort = () => resolve(false);
    xhr.send(file);
  });
}

/** Uploads waiting or running (the tray's count). */
export const activeUploads = (items: UploadItem[]) =>
  items.filter((i) => i.phase === "queued" || i.phase === "uploading" || i.phase === "confirming");

export function uploadLine(i: UploadItem): string {
  switch (i.phase) {
    case "queued": return "Queued";
    case "uploading": return `${Math.round(i.progress * 100)}% · ${formatBytes(i.size)}`;
    case "confirming": return "Making sizes…";
    case "done": return "Uploaded";
    case "cancelled": return "Cancelled";
    default: return i.error ?? "Upload failed";
  }
}

// ---------------------------------------------------------------- the library's query

export type SortKey = "newest" | "oldest" | "updated" | "az" | "za" | "size_asc" | "size_desc";
export const SORTS: { key: SortKey; label: string; column: string; direction: "asc" | "desc" }[] = [
  { key: "newest", label: "Most recent uploads", column: "created_at", direction: "desc" },
  { key: "oldest", label: "Oldest uploads", column: "created_at", direction: "asc" },
  { key: "updated", label: "Most recent updates", column: "updated_at", direction: "desc" },
  { key: "az", label: "Alphabetical order (A to Z)", column: "name", direction: "asc" },
  { key: "za", label: "Reverse alphabetical order (Z to A)", column: "name", direction: "desc" },
  { key: "size_asc", label: "File size (smallest first)", column: "size_bytes", direction: "asc" },
  { key: "size_desc", label: "File size (largest first)", column: "size_bytes", direction: "desc" },
];

export type DateRange = "" | "day" | "week" | "month" | "year";
export const DATE_RANGES: { key: DateRange; label: string; days: number }[] = [
  { key: "day", label: "last day", days: 1 },
  { key: "week", label: "last week", days: 7 },
  { key: "month", label: "last month", days: 31 },
  { key: "year", label: "last year", days: 366 },
];

export type LibraryQuery = {
  folder: number | null;
  q: string;
  everywhere: boolean;
  kinds: Kind[];
  date: DateRange;
  usage: "" | "used" | "unused";
  sort: SortKey;
};

/** The `where` of the files list for a query (the server filters; nothing is filtered here). */
export function filesWhere(q: LibraryQuery, now = Date.now()): Record<string, unknown> {
  const w: Record<string, unknown> = { state: "ready" };
  if (!(q.q && q.everywhere)) w.folder_key = q.folder ?? 0;
  if (q.q) w.search_text = { like: q.q };
  if (q.kinds.length > 0) w.kind = q.kinds.length === 1 ? q.kinds[0] : q.kinds;
  if (q.usage) w.is_used = q.usage === "used" ? 1 : 0;
  if (q.date) {
    const d = DATE_RANGES.find((x) => x.key === q.date);
    if (d) w.created_at = { gte: new Date(now - d.days * 86_400_000).toISOString() };
  }
  return w;
}

/** The library's state in the URL (?folder=&q=&type=&sort=&view=), so links and Back work. */
export function readQuery(p: URLSearchParams): LibraryQuery & { view: "grid" | "list" } {
  const folder = p.get("folder");
  const sort = (p.get("sort") ?? localStorage.getItem("contrapi.media.sort") ?? "newest") as SortKey;
  const view = (p.get("view") ?? localStorage.getItem("contrapi.media.view") ?? "grid") as "grid" | "list";
  return {
    folder: folder && /^\d+$/.test(folder) ? Number(folder) : null,
    q: p.get("q") ?? "",
    everywhere: p.get("scope") === "all",
    kinds: (p.get("type") ?? "").split(",").filter((k): k is Kind => KINDS.some((x) => x.kind === k)),
    date: (p.get("date") ?? "") as DateRange,
    usage: (p.get("usage") ?? "") as "" | "used" | "unused",
    sort: SORTS.some((s) => s.key === sort) ? sort : "newest",
    view: view === "list" ? "list" : "grid",
  };
}

export const mediaPath = (folder: number | null) => (folder === null ? "/media" : `/media?folder=${folder}`);

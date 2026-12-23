import { observer, useCan } from "@vantage-ui/client/react";
import { Copy, Download, FolderInput, FolderPlus, Grid2x2, Link as LinkIcon, List, Pencil, RotateCcw, Trash2, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import type { Schema } from "../vantage.gen";
import { useDb } from "../db";
import { usePerson } from "../person";
import { shortDate } from "../format";
import { showToast } from "../components/Toaster";
import {
  DATE_RANGES, KINDS, extLabel, formatBytes, readQuery, uploads, type FileRow, type FolderRow, type LibraryQuery, type SortKey,
} from "../media";
import {
  Breadcrumbs, DateSelect, FolderTree, GridSkeleton, KindChips, PAGE, SearchBox, SortSelect, UsageSelect, useAllFolders, useLibrary,
} from "../components/media/browse";
import { ActionMenu, FileCard, FileThumb, FolderCard, btn, btnPrimary, mediaRights, type MenuEntry } from "../components/media/parts";
import { FileDetails, copyLink } from "../components/media/details";
import { DeleteMediaDialog, FolderNameDialog, MoveDialog } from "../components/media/dialogs";
import { UploadDialog } from "../components/media/uploads";

/*
 * The Media Library page (chunk 08, mockups library.html and file-details.html): the folder tree,
 * breadcrumbs, search (this folder / everywhere), type / date / usage filters as chips, sort,
 * grid or list, folders then files, bulk select, move and delete, the details panel, uploads by
 * picking or dropping anywhere on the page. `/media?folder=&q=&scope=&type=&date=&usage=&sort=&view=`.
 * Spec: agents/chunks/08-media-library/notes/library-screens.md, folders.md, usage-and-delete.md
 */

export const MediaLibrary = observer(() => {
  const db = useDb();
  const person = usePerson();
  const can = useCan<Schema>();
  const rights = mediaRights(person);
  const mayUpload = rights.upload && can.start_upload !== false;
  const [params, setParams] = useSearchParams();
  const q = readQuery(params);
  const [count, setCount] = useState(PAGE);
  const { folders, files, page, foldersLoading } = useLibrary(q, count);
  const { folders: allFolders } = useAllFolders();
  const [selFiles, setSelFiles] = useState<Set<string>>(new Set());
  const [selFolders, setSelFolders] = useState<Set<string>>(new Set());
  const [details, setDetails] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | "upload" | "new-folder" | "rename" | "move" | "delete">(null);
  const [target, setTarget] = useState<{ files: FileRow[]; folders: FolderRow[] } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropOver, setDropOver] = useState(false);
  const [maxMb, setMaxMb] = useState(20);
  const current = q.folder === null ? null : allFolders.find((f) => Number(f.id) === q.folder) ?? null;
  const folderName = current?.name ?? "Home";

  useEffect(() => {
    void db.run.media_settings.start({}).done.then((o) => { if (o.ok) setMaxMb((o.value as { max_mb: number }).max_mb); });
  }, [db]);
  // A new folder or query starts from the first page and no selection.
  useEffect(() => { setCount(PAGE); setSelFiles(new Set()); setSelFolders(new Set()); }, [params.toString()]); // eslint-disable-line react-hooks/exhaustive-deps

  function update(patch: Partial<LibraryQuery & { view: string }>) {
    const next = new URLSearchParams(params);
    const set = (k: string, v: string | null) => { if (v === null || v === "") next.delete(k); else next.set(k, v); };
    if ("folder" in patch) set("folder", patch.folder === null || patch.folder === undefined ? null : String(patch.folder));
    if ("q" in patch) set("q", patch.q ?? "");
    if ("everywhere" in patch) set("scope", patch.everywhere ? "all" : null);
    if ("kinds" in patch) set("type", (patch.kinds ?? []).join(","));
    if ("date" in patch) set("date", patch.date ?? "");
    if ("usage" in patch) set("usage", patch.usage ?? "");
    if ("sort" in patch) { set("sort", patch.sort === "newest" ? null : patch.sort ?? null); localStorage.setItem("contrapi.media.sort", patch.sort ?? "newest"); }
    if ("view" in patch) { set("view", patch.view === "grid" ? null : patch.view ?? null); localStorage.setItem("contrapi.media.view", patch.view ?? "grid"); }
    setParams(next);
  }
  const open = (id: number | null) => { setDetails(null); update({ folder: id, q: "", everywhere: false }); };

  const filtered = q.kinds.length > 0 || q.date !== "" || q.usage !== "";
  const anySelected = selFiles.size + selFolders.size;
  const loadingFirst = page.items.length === 0 && !page.settled;

  const fileMenu = (f: FileRow): MenuEntry[] => [
    { label: "Edit details", icon: <Pencil size={14} />, onSelect: () => setDetails(f.id) },
    { label: "Copy link", icon: <Copy size={14} />, onSelect: () => void copyLink(f.url) },
    { label: "Download", icon: <Download size={14} />, onSelect: () => { if (f.url) window.open(f.url, "_blank", "noopener"); } },
    ...(rights.mayEdit(f) ? [{ label: "Move to…", icon: <FolderInput size={14} />, onSelect: () => { setTarget({ files: [f], folders: [] }); setDialog("move"); } }] : []),
    ...(rights.mayDelete(f) ? [{ label: "Delete", icon: <Trash2 size={14} />, danger: true, onSelect: () => { setTarget({ files: [f], folders: [] }); setDialog("delete"); } }] : []),
  ];

  async function moveDragged(to: number | null) {
    const ids = dragging ? dragging.split(",") : [];
    setDragging(null);
    const fileIds = ids.filter((x) => x.startsWith("f:")).map((x) => Number(x.slice(2)));
    const folderIds = ids.filter((x) => x.startsWith("d:")).map((x) => Number(x.slice(2)));
    if (!fileIds.length && !folderIds.length) return;
    const o = await db.run.move_media.start({ file_ids: fileIds, folder_ids: folderIds, ...(to !== null ? { to_folder_id: to } : {}) }).done;
    showToast(o.ok ? `Moved ${fileIds.length + folderIds.length} item${fileIds.length + folderIds.length === 1 ? "" : "s"}` : o.error.message, o.ok ? "success" : "error");
    setSelFiles(new Set());
    setSelFolders(new Set());
  }
  function dragStart(e: React.DragEvent, key: string) {
    const keys = (key.startsWith("f:") && selFiles.has(key.slice(2))) || (key.startsWith("d:") && selFolders.has(key.slice(2)))
      ? [...[...selFiles].map((x) => `f:${x}`), ...[...selFolders].map((x) => `d:${x}`)] : [key];
    e.dataTransfer.setData("text/plain", keys.join(","));
    e.dataTransfer.effectAllowed = "move";
    setDragging(keys.join(","));
  }

  const idx = details ? files.findIndex((f) => f.id === details) : -1;
  const selectedFiles = files.filter((f) => selFiles.has(f.id));
  const selectedFolders = folders.filter((f) => selFolders.has(f.id));
  const mayDeleteSelection = selectedFiles.every((f) => rights.mayDelete(f)) && selectedFolders.every((f) => rights.mayDelete(f));
  const mayMoveSelection = selectedFiles.every((f) => rights.mayEdit(f)) && selectedFolders.every((f) => rights.mayEdit(f));

  const folderMenu: MenuEntry[] = current ? [
    ...(rights.mayEdit(current) ? [
      { label: "Rename folder", icon: <Pencil size={14} />, onSelect: () => setDialog("rename") },
      { label: "Move to…", icon: <FolderInput size={14} />, onSelect: () => { setTarget({ files: [], folders: [current] }); setDialog("move"); } },
    ] : []),
    { label: "Copy link to folder", icon: <LinkIcon size={14} />, onSelect: () => void copyLink(`${location.origin}/media?folder=${current.id}`) },
    ...(rights.mayDelete(current) ? [{ label: "Delete folder", icon: <Trash2 size={14} />, danger: true, onSelect: () => { setTarget({ files: [], folders: [current] }); setDialog("delete"); } }] : []),
  ] : [];

  return (
    <div
      className="relative flex min-w-0 flex-1"
      onDragOver={(e) => { if (mayUpload && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDropOver(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDropOver(false); }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropOver(false);
        if (!mayUpload) return;
        const list = [...e.dataTransfer.files];
        if (list.length) { void uploads.add(list, { folderId: q.folder }); setDialog(null); showToast(`Uploading ${list.length} file${list.length === 1 ? "" : "s"} to ${folderName}`); }
      }}
    >
      {/* the folder tree */}
      <aside className="hidden w-56 shrink-0 overflow-auto border-r border-neutral-150 bg-neutral-0 p-3 md:block">
        <h1 className="mb-3 px-2 text-lg font-semibold text-neutral-800">Media Library</h1>
        <FolderTree folders={allFolders} current={q.folder} onOpen={open} dragging={dragging} onDrop={(to) => void moveDragged(to)} />
      </aside>

      <main className="flex min-w-0 flex-1 flex-col overflow-auto">
        <header className="flex flex-col gap-3 border-b border-neutral-150 bg-neutral-0 px-6 py-4">
          <Breadcrumbs folders={allFolders} current={q.folder} onOpen={open} />
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-semibold text-neutral-800">{current ? current.name : "Media Library"}</h2>
            {folderMenu.length > 0 && <ActionMenu label="Folder actions" entries={folderMenu} />}
            <span className="flex-1" />
            {rights.readOnly && <span className="rounded bg-neutral-100 px-2 py-0.5 text-xs font-semibold text-neutral-600">Read only</span>}
          </div>
          {anySelected > 0 ? (
            <div role="toolbar" aria-label="Selection" className="flex flex-wrap items-center gap-2 rounded border border-primary-200 bg-primary-100 px-3 py-2">
              <span className="text-sm font-semibold text-neutral-800">{anySelected} item{anySelected === 1 ? "" : "s"} selected</span>
              <button type="button" className={btn} onClick={() => { setSelFiles(new Set(files.map((f) => f.id))); setSelFolders(new Set(folders.map((f) => f.id))); }}>Select all</button>
              {mayMoveSelection && rights.upload && <button type="button" className={btn} onClick={() => { setTarget({ files: selectedFiles, folders: selectedFolders }); setDialog("move"); }}><FolderInput size={14} /> Move to…</button>}
              {mayDeleteSelection && rights.mayDeleteAny && <button type="button" className={btn} onClick={() => { setTarget({ files: selectedFiles, folders: selectedFolders }); setDialog("delete"); }}><Trash2 size={14} /> Delete</button>}
              <span className="flex-1" />
              <button type="button" className="text-sm font-semibold text-primary-600 hover:underline" onClick={() => { setSelFiles(new Set()); setSelFolders(new Set()); }}>Clear selection</button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <SearchBox value={q.q} everywhere={q.everywhere} onChange={(v) => update({ q: v })} onScope={(e) => update({ everywhere: e })} />
              <SortSelect value={q.sort} onChange={(v) => update({ sort: v as SortKey })} />
              <div role="radiogroup" aria-label="View" className="inline-flex overflow-hidden rounded border border-neutral-200 bg-neutral-0">
                <button type="button" role="radio" aria-checked={q.view === "grid"} onClick={() => update({ view: "grid" })} className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold ${q.view === "grid" ? "bg-neutral-800 text-white" : "text-neutral-600"}`}><Grid2x2 size={13} /> Grid</button>
                <button type="button" role="radio" aria-checked={q.view === "list"} onClick={() => update({ view: "list" })} className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold ${q.view === "list" ? "bg-neutral-800 text-white" : "text-neutral-600"}`}><List size={13} /> List</button>
              </div>
              <span className="flex-1" />
              {mayUpload && <button type="button" className={btn} onClick={() => setDialog("new-folder")}><FolderPlus size={14} /> New folder</button>}
              {mayUpload && <button type="button" className={btnPrimary} onClick={() => setDialog("upload")}><Upload size={14} /> Upload</button>}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <KindChips value={q.kinds} onChange={(v) => update({ kinds: v })} />
            <DateSelect value={q.date} onChange={(v) => update({ date: v as LibraryQuery["date"] })} />
            <UsageSelect value={q.usage} onChange={(v) => update({ usage: v as LibraryQuery["usage"] })} />
            {filtered && <button type="button" className="text-xs font-semibold text-primary-600 hover:underline" onClick={() => update({ kinds: [], date: "", usage: "" })}>Clear filters</button>}
          </div>
          {filtered && (
            <p className="text-xs text-neutral-600">
              Filters: {[...q.kinds.map((k) => `Type: ${KINDS.find((x) => x.kind === k)?.label}`),
                ...(q.date ? [`Uploaded: ${DATE_RANGES.find((d) => d.key === q.date)?.label}`] : []),
                ...(q.usage ? [`Usage: ${q.usage === "used" ? "Used" : "Unused"}`] : [])].join(" · ")}
            </p>
          )}
        </header>

        <div className="flex flex-col gap-5 px-6 py-5">
          {page.error ? (
            <div role="alert" className="flex flex-col items-center gap-2 rounded border border-neutral-150 bg-neutral-0 px-6 py-10 text-center">
              <p className="font-semibold text-red-700">An error occurred while fetching assets.</p>
              <p className="text-sm text-neutral-600">{page.error}</p>
              <button type="button" className={btn} onClick={() => void db.reconnect()}><RotateCcw size={14} /> Retry</button>
            </div>
          ) : (
            <>
              {folders.length > 0 && (
                <section aria-label="Folders" className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold uppercase text-neutral-600">Folders ({folders.length})</h3>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3">
                    {folders.map((f) => (
                      <div key={f.id} draggable={rights.mayEdit(f)} onDragStart={(e) => dragStart(e, `d:${f.id}`)} onDragEnd={() => setDragging(null)}>
                        <FolderCard folder={f} onOpen={() => open(Number(f.id))}
                          selected={selFolders.has(f.id)}
                          onSelect={rights.upload ? (on) => setSelFolders((s) => { const n = new Set(s); if (on) n.add(f.id); else n.delete(f.id); return n; }) : undefined}
                          onDropFiles={dragging ? () => void moveDragged(Number(f.id)) : undefined} />
                      </div>
                    ))}
                  </div>
                </section>
              )}
              <section aria-label="Assets" className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase text-neutral-600">
                  Assets ({page.lengthExact ? page.length : `${page.length}+`})
                </h3>
                {loadingFirst || foldersLoading ? <GridSkeleton /> : files.length === 0 ? (
                  <Empty q={q} hasFolders={folders.length > 0} mayUpload={mayUpload}
                    onClearSearch={() => update({ q: "" })} onClearFilters={() => update({ kinds: [], date: "", usage: "" })}
                    onUpload={() => setDialog("upload")} onNewFolder={() => setDialog("new-folder")} />
                ) : q.view === "grid" ? (
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
                    {files.map((f) => (
                      <FileCard key={f.id} file={f} selected={selFiles.has(f.id)} active={details === f.id}
                        onSelect={(on) => setSelFiles((s) => { const n = new Set(s); if (on) n.add(f.id); else n.delete(f.id); return n; })}
                        onOpen={() => setDetails(f.id)}
                        draggable={rights.mayEdit(f)} onDragStart={(e) => dragStart(e, `f:${f.id}`)}
                        menu={<ActionMenu label={`Actions for ${f.name}`} entries={fileMenu(f)} />} />
                    ))}
                  </div>
                ) : (
                  <FileTable files={files} folders={[]} sel={selFiles} details={details}
                    onSelect={(id, on) => setSelFiles((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; })}
                    onOpen={(f) => setDetails(f.id)} menu={fileMenu} />
                )}
                {!page.lengthExact || files.length < page.length ? (
                  files.length > 0 && (
                    <div className="flex justify-center pt-2">
                      <button type="button" className={btn} disabled={page.fetching} onClick={() => setCount((c) => c + PAGE)}>
                        {page.fetching ? "Loading more assets…" : `Show more${page.lengthExact ? ` (${page.length - files.length})` : ""}`}
                      </button>
                    </div>
                  )
                ) : null}
              </section>
            </>
          )}
        </div>
      </main>

      {details && (
        <FileDetails key={details} fileId={details} rights={rights} onClose={() => setDetails(null)}
          onPrev={idx > 0 ? () => setDetails(files[idx - 1]!.id) : undefined}
          onNext={idx >= 0 && idx < files.length - 1 ? () => setDetails(files[idx + 1]!.id) : undefined} />
      )}

      {dropOver && (
        <div className="pointer-events-none absolute inset-2 z-20 flex items-center justify-center rounded-md border-4 border-dashed border-primary-600 bg-primary-100/80 text-lg text-neutral-800">
          Drop here to upload to&nbsp;<strong>{folderName}</strong>
        </div>
      )}
      {dragging && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-30 -translate-x-1/2 rounded bg-neutral-900 px-3 py-1.5 text-xs text-white">
          Picked up {dragging.split(",").length} item{dragging.split(",").length === 1 ? "" : "s"}. Drop on a folder to move.
        </div>
      )}

      {dialog === "upload" && <UploadDialog folderId={q.folder} folderName={folderName} maxMb={maxMb} onClose={() => setDialog(null)} />}
      {dialog === "new-folder" && <FolderNameDialog mode="create" parentId={q.folder} parentName={folderName} onClose={(id) => { setDialog(null); if (id) showToast("Folder created"); }} />}
      {dialog === "rename" && current && <FolderNameDialog mode="rename" parentId={current.parent_id} parentName="" folder={current} onClose={() => setDialog(null)} />}
      {dialog === "move" && target && (
        <MoveDialog fileIds={target.files.map((f) => f.id)} folderIds={target.folders.map((f) => f.id)}
          onClose={(moved) => { setDialog(null); if (moved) { showToast("Moved"); setSelFiles(new Set()); setSelFolders(new Set()); } }} />
      )}
      {dialog === "delete" && target && (
        <DeleteMediaDialog files={target.files} folders={target.folders} onClose={(deleted) => {
          setDialog(null);
          if (!deleted) return;
          showToast("Deleted");
          setSelFiles(new Set());
          setSelFolders(new Set());
          if (target.files.some((f) => f.id === details)) setDetails(null);
          if (current && target.folders.some((f) => f.id === current.id)) open(current.parent_id);
        }} />
      )}
    </div>
  );
});

function Empty({ q, hasFolders, mayUpload, onClearSearch, onClearFilters, onUpload, onNewFolder }: {
  q: LibraryQuery; hasFolders: boolean; mayUpload: boolean;
  onClearSearch: () => void; onClearFilters: () => void; onUpload: () => void; onNewFolder: () => void;
}) {
  const filtered = q.kinds.length > 0 || q.date !== "" || q.usage !== "";
  return (
    <div className="flex flex-col items-center gap-2 rounded border border-dashed border-neutral-200 bg-neutral-0 px-6 py-10 text-center">
      {q.q ? (
        <>
          <p className="font-semibold text-neutral-800">No assets or folders match "{q.q}"</p>
          <p className="text-sm text-neutral-600">{q.everywhere ? "Searching everywhere." : "Searching this folder."}</p>
          <button type="button" className={btn} onClick={onClearSearch}>Clear search</button>
        </>
      ) : filtered ? (
        <>
          <p className="font-semibold text-neutral-800">No items matched current filters</p>
          <button type="button" className={btn} onClick={onClearFilters}>Clear filters</button>
        </>
      ) : hasFolders ? (
        <p className="text-sm text-neutral-600">No assets in this folder yet.</p>
      ) : (
        <>
          <p className="font-semibold text-neutral-800">No assets yet</p>
          <p className="text-sm text-neutral-600">Get started by uploading assets or creating a folder.</p>
          {mayUpload && (
            <div className="flex gap-2">
              <button type="button" className={btnPrimary} onClick={onUpload}>Upload</button>
              <button type="button" className={btn} onClick={onNewFolder}>New folder</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** The list view (Strapi's "Table view"). */
export function FileTable({ files, sel, details, onSelect, onOpen, menu }: {
  files: FileRow[]; folders: FolderRow[]; sel: Set<string>; details: string | null;
  onSelect: (id: string, on: boolean) => void; onOpen: (f: FileRow) => void; menu: (f: FileRow) => MenuEntry[];
}) {
  const th = "px-2 py-2 text-left text-xs font-semibold uppercase text-neutral-600";
  return (
    <div className="overflow-x-auto rounded border border-neutral-150 bg-neutral-0">
      <table className="w-full text-sm">
        <thead className="border-b border-neutral-150 bg-neutral-100">
          <tr>
            <th className="w-8 px-2"><span className="sr-only">Select</span></th>
            <th className={th}><span className="sr-only">Preview</span></th>
            <th className={th}>Name</th>
            <th className={th}>Type</th>
            <th className={th}>Size</th>
            <th className={th}>Dimensions</th>
            <th className={th}>Uploaded</th>
            <th className={th}>Last modified</th>
            <th className={th}>Uploaded by</th>
            <th className={th}>Used in</th>
            <th className="w-10"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {files.map((f) => (
            <tr key={f.id} className={`border-b border-neutral-150 last:border-b-0 ${details === f.id ? "bg-primary-100" : "hover:bg-neutral-100"}`}>
              <td className="px-2"><input type="checkbox" aria-label={`Select ${f.name}`} checked={sel.has(f.id)} onChange={(e) => onSelect(f.id, e.target.checked)} className="accent-primary-600" /></td>
              <td className="px-2 py-1.5"><button type="button" onClick={() => onOpen(f)} aria-label={`Open ${f.name}`} className="block w-14 overflow-hidden rounded border border-neutral-150"><FileThumb file={f} className="h-10" /></button></td>
              <td className="px-2"><button type="button" onClick={() => onOpen(f)} className="block w-64 truncate text-left font-semibold text-neutral-800 hover:text-primary-600" title={f.name ?? ""}>{f.name}</button></td>
              <td className="px-2 text-neutral-600">{extLabel(f)}</td>
              <td className="whitespace-nowrap px-2 tabular-nums text-neutral-600">{formatBytes(f.size_bytes)}</td>
              <td className="whitespace-nowrap px-2 tabular-nums text-neutral-600">{f.width && f.height ? `${f.width}×${f.height}` : "—"}</td>
              <td className="whitespace-nowrap px-2 text-neutral-600" title={f.created_at ?? ""}>{shortDate(f.created_at)}</td>
              <td className="whitespace-nowrap px-2 text-neutral-600" title={f.updated_at ?? ""}>{shortDate(f.updated_at)}</td>
              <td className="whitespace-nowrap px-2 text-neutral-600">{f["created_by.name"] ?? "—"}</td>
              <td className="whitespace-nowrap px-2 text-neutral-600">{f.use_count ? `${f.use_count} entr${f.use_count === 1 ? "y" : "ies"}` : "—"}</td>
              <td className="px-2"><ActionMenu label={`Actions for ${f.name}`} entries={menu(f)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


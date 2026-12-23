import { observer } from "@vantage-ui/client/react";
import { RotateCcw, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { usePerson } from "../../person";
import { acceptAttr, acceptsText, capitalise, uploads, useUploads, type Kind, type LibraryQuery } from "../../media";
import { Breadcrumbs, GridSkeleton, KindChips, PAGE, SearchBox, SortSelect, useAllFolders, useLibrary } from "./browse";
import { FileCard, FolderCard, MediaModal, btn, btnPrimary, mediaRights } from "./parts";
import { UploadRows } from "./uploads";

/* The media picker (chunk 08, mockup picker.html): the library's browsing in a dialog for a
 * media field or the Blocks editor's Image. The type filter starts at what the field accepts and
 * offers nothing else; a single field takes one file, a multiple one numbers the files in the
 * order they will appear. "Upload files" uploads into the folder being browsed and selects the
 * new files once ready. */

export const MediaPicker = observer(({ title, accepts, multiple, onClose, onChoose }: {
  title: string;
  accepts: Kind[];
  multiple: boolean;
  onClose: () => void;
  onChoose: (fileIds: string[]) => void;
}) => {
  const person = usePerson();
  const rights = mediaRights(person);
  const [q, setQ] = useState<LibraryQuery>({ folder: null, q: "", everywhere: false, kinds: accepts.length === 4 ? [] : [...accepts], date: "", usage: "", sort: "newest" });
  const [count, setCount] = useState(PAGE);
  const { folders, files, page } = useLibrary({ ...q, kinds: q.kinds.length ? q.kinds : accepts.length === 4 ? [] : accepts }, count, { alwaysFolders: true });
  const { folders: all } = useAllFolders();
  const [picked, setPicked] = useState<string[]>([]);
  const [rowIds, setRowIds] = useState<string[]>([]);
  const allUploads = useUploads();
  const rows = allUploads.filter((r) => rowIds.includes(r.id));
  const waiting = rows.some((r) => r.phase === "queued" || r.phase === "uploading" || r.phase === "confirming");
  const input = useRef<HTMLInputElement>(null);
  const holdRef = useRef<(() => void) | null>(null);

  const toggle = (id: string) => {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : multiple ? [...p, id] : [id]));
  };
  function upload(list: File[]) {
    if (!holdRef.current) holdRef.current = uploads.hold();
    const { ids, done } = uploads.add(multiple ? list : list.slice(0, 1), { folderId: q.folder });
    setRowIds((r) => [...r, ...ids]);
    for (const d of done) void d.then((fileId) => { if (fileId) setPicked((p) => (multiple ? [...p, fileId] : [fileId])); });
  }
  function close() { holdRef.current?.(); onClose(); }

  const n = picked.length;
  const chooseLabel = multiple ? `Add ${n} asset${n === 1 ? "" : "s"}` : "Choose";
  return (
    <MediaModal
      title={title}
      onClose={close}
      width="w-[60rem]"
      footer={
        <>
          <span className="text-sm text-neutral-600">
            {multiple ? (n ? <>{n} selected · <button type="button" className="font-semibold text-primary-600 hover:underline" onClick={() => setPicked([])}>Clear</button></> : "Select one or more files")
              : "This field accepts only one file."}
          </span>
          <span className="flex gap-2">
            <button type="button" className={btn} onClick={close}>Cancel</button>
            <button type="button" className={btnPrimary} disabled={n === 0 || waiting} onClick={() => { holdRef.current?.(); onChoose(picked); }}>
              {waiting ? `${chooseLabel} (waiting for the upload)` : chooseLabel}
            </button>
          </span>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox value={q.q} everywhere={q.everywhere} onChange={(v) => { setQ({ ...q, q: v }); setCount(PAGE); }} onScope={(e) => setQ({ ...q, everywhere: e })} />
          {accepts.length > 1 ? (
            <KindChips value={q.kinds} only={accepts} onChange={(v) => { setQ({ ...q, kinds: v }); setCount(PAGE); }} />
          ) : (
            <span className="rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-neutral-600">{capitalise(acceptsText(accepts))}</span>
          )}
          <SortSelect value={q.sort} onChange={(v) => setQ({ ...q, sort: v as LibraryQuery["sort"] })} />
          <span className="flex-1" />
          {rights.upload && (
            <button type="button" className={btn} onClick={() => input.current?.click()}><Upload size={14} /> Upload files</button>
          )}
          <input ref={input} type="file" multiple={multiple} accept={acceptAttr(accepts)} className="sr-only" aria-label="Upload files"
            onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; if (l.length) upload(l); }} />
        </div>
        <Breadcrumbs folders={all} current={q.folder} onOpen={(id) => { setQ({ ...q, folder: id, q: "", everywhere: false }); setCount(PAGE); }} />
        <UploadRows items={rows} />
        {page.error ? (
          <div role="alert" className="flex flex-col items-center gap-2 py-8 text-center">
            <p className="font-semibold text-red-700">An error occurred while fetching assets.</p>
            <button type="button" className={btn} onClick={() => setCount((c) => c)}><RotateCcw size={14} /> Retry</button>
          </div>
        ) : (
          <>
            {folders.length > 0 && (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2">
                {folders.map((f) => <FolderCard key={f.id} folder={f} onOpen={() => { setQ({ ...q, folder: Number(f.id), q: "" }); setCount(PAGE); }} />)}
              </div>
            )}
            {page.items.length === 0 && !page.settled ? <GridSkeleton n={8} /> : files.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded border border-dashed border-neutral-200 px-6 py-8 text-center">
                {q.q ? (
                  <>
                    <p className="font-semibold text-neutral-800">No assets or folders match "{q.q}".</p>
                    <button type="button" className={btn} onClick={() => setQ({ ...q, q: "" })}>Clear search</button>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-neutral-800">No assets yet</p>
                    {rights.upload && <button type="button" className={btnPrimary} onClick={() => input.current?.click()}>Upload files</button>}
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
                {files.map((f) => {
                  const pos = picked.indexOf(f.id);
                  return (
                    <FileCard key={f.id} file={f} selected={pos >= 0} onOpen={() => toggle(f.id)} onSelect={() => toggle(f.id)}
                      badge={pos >= 0 && multiple ? <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary-600 text-[11px] font-semibold text-white">{pos + 1}</span> : undefined}
                      checkable={!(pos >= 0 && multiple)} />
                  );
                })}
              </div>
            )}
            {files.length > 0 && files.length < page.length && (
              <div className="flex justify-center"><button type="button" className={btn} onClick={() => setCount((c) => c + PAGE)}>Show more</button></div>
            )}
          </>
        )}
      </div>
    </MediaModal>
  );
});

import { observer, useCollection } from "@vantage-ui/client/react";
import { useState } from "react";
import { Link } from "react-router";
import { refusalText } from "../edit/form";
import { useDb } from "../../db";
import { findType, editPath } from "../../contentTypes";
import { SimpleSelect } from "../ui";
import type { FileRow, FolderRow } from "../../media";
import { MediaModal, btn, btnDanger, btnPrimary, inputCls } from "./parts";

/* The library's small dialogs (chunk 08, mockup library.html states 8 to 11): new / rename
 * folder, Move to…, and Delete with the counts and, when a file is used, where. */

/** "Home › logos › old" for a folder id, from the loaded folders. */
export function folderPath(folders: readonly FolderRow[], id: number | null): string {
  const names: string[] = [];
  let cur = id === null ? undefined : folders.find((f) => Number(f.id) === id);
  let hops = 0;
  while (cur && hops < 50) {
    names.unshift(cur.name ?? "");
    const parent = cur.parent_id;
    cur = parent === null ? undefined : folders.find((f) => Number(f.id) === parent);
    hops += 1;
  }
  return ["Home", ...names].join(" › ");
}

/** New folder in <parent>, or Rename folder: the name, the server's refusal under the field. */
export function FolderNameDialog({ mode, parentId, parentName, folder, onClose }: {
  mode: "create" | "rename";
  parentId: number | null;
  parentName: string;
  folder?: FolderRow;
  onClose: (createdId?: number) => void;
}) {
  const db = useDb();
  const [name, setName] = useState(folder?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (mode === "create") {
        const o = await db.run.create_folder.start({ name, ...(parentId !== null ? { parent_id: parentId } : {}) }).done;
        if (!o.ok) { setError(refusalText(o.error.message)); return; }
        onClose(Number((o.value as { id: number }).id));
      } else if (folder) {
        const r = await (folder as unknown as { patch: (v: Record<string, unknown>) => Promise<{ ok: boolean; error?: { message: string } }> }).patch({ name });
        if (!r.ok) { setError(refusalText(r.error?.message ?? "Couldn't rename the folder")); return; }
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <MediaModal
      title={mode === "create" ? `New folder in ${parentName}` : "Rename folder"}
      onClose={() => onClose()}
      footer={
        <>
          <button type="button" className={btn} onClick={() => onClose()}>Cancel</button>
          <button type="button" className={btnPrimary} disabled={busy || name === ""} onClick={() => void submit()}>
            {mode === "create" ? "Create" : "Rename"}
          </button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="flex flex-col gap-1">
        <label htmlFor="folder-name" className="text-xs font-semibold text-neutral-800">Folder name <span className="text-red-600" aria-hidden>*</span></label>
        <input id="folder-name" autoFocus value={name} onChange={(e) => { setName(e.target.value); setError(null); }}
          className={`${inputCls} ${error ? "!border-red-600" : ""}`} aria-invalid={Boolean(error)} />
        {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      </form>
    </MediaModal>
  );
}

/** Move N items to a folder (or Home). The folders being moved, and those inside them, aren't offered. */
export const MoveDialog = observer(({ fileIds, folderIds, onClose }: {
  fileIds: string[];
  folderIds: string[];
  onClose: (moved: boolean) => void;
}) => {
  const db = useDb();
  const { items: folders } = useCollection(db.folders.sort("path", "asc"));
  const [to, setTo] = useState<string>("home");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const moving = new Set(folderIds);
  const blocked = (f: FolderRow) => {
    let cur: FolderRow | undefined = f;
    let hops = 0;
    while (cur && hops < 50) {
      if (moving.has(cur.id)) return true;
      const p: number | null = cur.parent_id;
      cur = p === null ? undefined : (folders.find((x) => Number(x.id) === p) as unknown as FolderRow | undefined);
      hops += 1;
    }
    return false;
  };
  const options = [{ value: "home", label: "Home" },
    ...folders.filter((f) => !blocked(f as unknown as FolderRow)).map((f) => ({ value: f.id, label: folderPath(folders as unknown as FolderRow[], Number(f.id)) }))];
  const n = fileIds.length + folderIds.length;
  async function move() {
    setBusy(true);
    setError(null);
    const o = await db.run.move_media.start({
      file_ids: fileIds.map(Number), folder_ids: folderIds.map(Number), ...(to !== "home" ? { to_folder_id: Number(to) } : {}),
    }).done;
    setBusy(false);
    if (!o.ok) { setError(refusalText(o.error.message)); return; }
    onClose(true);
  }
  return (
    <MediaModal
      title={`Move ${n} item${n === 1 ? "" : "s"}`}
      onClose={() => onClose(false)}
      footer={
        <>
          <button type="button" className={btn} onClick={() => onClose(false)}>Cancel</button>
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => void move()}>Move</button>
        </>
      }
    >
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-neutral-800">Move to</span>
        <div className="[&>div]:w-full"><SimpleSelect ariaLabel="Move to" value={to} onChange={setTo} options={options} className="w-full" /></div>
        {folderIds.length > 0 && <p className="text-xs text-neutral-600">Folders you are moving, and the folders inside them, aren't offered.</p>}
        {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      </div>
    </MediaModal>
  );
});

/** Where the used files are, as links to their entries (State 9). */
const UsageList = observer(({ file }: { file: FileRow }) => {
  const db = useDb();
  const { items } = useCollection(db.file_usages.where({ file_id: Number(file.id) }).sort("entry_title", "asc"));
  const n = file.use_count ?? items.length;
  return (
    <div className="flex flex-col gap-1">
      <p className="font-semibold text-red-700">{file.name} is used in {n} entr{n === 1 ? "y" : "ies"}. Remove it from them first.</p>
      <UsageLinks items={items as unknown as UsageRow[]} />
      {items.length < n && <p className="text-xs text-neutral-600">and {n - items.length} you can't open</p>}
    </div>
  );
});

export type UsageRow = { id: string; entry_type: string | null; entry_document_id: string | null; locale: string | null; entry_status: string | null; entry_title: string | null; field: string | null };

/** "Global (English) › SEO › Meta image · published", each a link to the entry's edit view. */
export function UsageLinks({ items }: { items: readonly UsageRow[] }) {
  return (
    <ul className="flex flex-col gap-0.5 text-sm">
      {items.map((u) => {
        const t = findType(u.entry_type ?? undefined);
        const label = `${u.entry_title || "Untitled"}${u.locale ? ` (${u.locale})` : ""} › ${u.field ?? ""}`;
        return (
          <li key={u.id}>
            {t && u.entry_document_id ? (
              <Link to={editPath(t, u.entry_document_id, u.locale ?? "en")} className="text-primary-600 hover:underline">{label}</Link>
            ) : label}
            <span className="text-neutral-600"> · {t?.displayName ?? u.entry_type} · {u.entry_status}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Delete N items: the counts; used files listed with where, and Delete off (Q4). */
export function DeleteMediaDialog({ files, folders, onClose }: {
  files: FileRow[];
  folders: FolderRow[];
  onClose: (deleted: boolean) => void;
}) {
  const db = useDb();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const used = files.filter((f) => (f.use_count ?? 0) > 0);
  const n = files.length + folders.length;
  const inside = folders.reduce((s, f) => s + (f.file_count ?? 0), 0);
  const parts = [
    files.length ? `${files.length} file${files.length === 1 ? "" : "s"}` : "",
    folders.length ? `${folders.length} folder${folders.length === 1 ? "" : "s"}${inside ? ` (with ${inside} file${inside === 1 ? "" : "s"} inside)` : ""}` : "",
  ].filter(Boolean).join(" and ");
  async function del() {
    setBusy(true);
    setError(null);
    const o = await db.run.delete_media.start({ file_ids: files.map((f) => Number(f.id)), folder_ids: folders.map((f) => Number(f.id)) }).done;
    setBusy(false);
    if (!o.ok) { setError(refusalText(o.error.message)); return; }
    onClose(true);
  }
  return (
    <MediaModal
      role="alertdialog"
      title={n === 1 && files.length === 1 ? "Delete this media file?" : `Delete ${n} items?`}
      onClose={() => onClose(false)}
      footer={
        <>
          <button type="button" className={btn} onClick={() => onClose(false)}>Cancel</button>
          <button type="button" className={btnDanger} disabled={busy || used.length > 0} onClick={() => void del()}>Delete</button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {used.length === 0 ? (
          <p>{parts} will be deleted. This can't be undone.</p>
        ) : (
          <>
            {used.map((f) => <UsageList key={f.id} file={f} />)}
            {files.length > used.length && (
              <p className="text-xs text-neutral-600">
                {files.filter((f) => !used.includes(f)).map((f) => f.name).join(", ")} {files.length - used.length === 1 ? "is" : "are"} unused and could be deleted on {files.length - used.length === 1 ? "its" : "their"} own.
              </p>
            )}
          </>
        )}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </div>
    </MediaModal>
  );
}

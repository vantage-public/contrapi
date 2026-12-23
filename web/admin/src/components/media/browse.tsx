import { observer, useCollection, useWindow } from "@vantage-ui/client/react";
import { ChevronDown, ChevronRight, Folder, FolderOpen, House, Search, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useDb } from "../../db";
import { DATE_RANGES, KINDS, SORTS, filesWhere, type FileRow, type FolderRow, type Kind, type LibraryQuery } from "../../media";
import { SimpleSelect } from "../ui";
import { inputCls } from "./parts";

/* Browsing the library (chunk 08): the data hooks, the folder tree, the search and filter
 * controls. Shared by the Media Library page and the media picker. The server filters, sorts
 * and pages every list. */

export const PAGE = 60;

/** The folders inside the current folder (none while searching everywhere), and one window of files. */
export function useLibrary(q: LibraryQuery, count: number, opts: { alwaysFolders?: boolean } = {}) {
  const db = useDb();
  const sort = SORTS.find((s) => s.key === q.sort) ?? SORTS[0]!;
  const folderWhere: Record<string, unknown> = { parent_key: q.folder ?? 0 };
  if (q.q) folderWhere.name = { like: q.q };
  const folders = useCollection(db.folders.where(folderWhere).sort("name", "asc"));
  const page = useWindow(db.files.where(filesWhere(q)).sort(sort.column, sort.direction), 0, count);
  const showFolders = !(q.q && q.everywhere) && (opts.alwaysFolders || (q.kinds.length === 0 && !q.usage && !q.date));
  return {
    folders: showFolders ? (folders.items as unknown as FolderRow[]) : [],
    foldersLoading: folders.loadState === "loading",
    files: page.items.filter((x): x is NonNullable<typeof x> => x !== undefined) as unknown as FileRow[],
    page,
  };
}

/** Every folder (a library has few), for the tree, the breadcrumbs and the Move dialog. */
export function useAllFolders() {
  const db = useDb();
  const { items, loadState, error } = useCollection(db.folders.sort("name", "asc"));
  return { folders: items as unknown as FolderRow[], loading: loadState === "loading", error };
}

/** Home › logos › old as links. */
export function Breadcrumbs({ folders, current, onOpen }: { folders: FolderRow[]; current: number | null; onOpen: (id: number | null) => void }) {
  const chain: FolderRow[] = [];
  let cur = current === null ? undefined : folders.find((f) => Number(f.id) === current);
  let hops = 0;
  while (cur && hops < 50) {
    chain.unshift(cur);
    const p = cur.parent_id;
    cur = p === null ? undefined : folders.find((f) => Number(f.id) === p);
    hops += 1;
  }
  return (
    <nav aria-label="Breadcrumbs" className="flex flex-wrap items-center gap-1 text-xs text-neutral-600">
      <button type="button" onClick={() => onOpen(null)} className="hover:text-primary-600 hover:underline">Home</button>
      {chain.map((f, i) => (
        <span key={f.id} className="flex items-center gap-1">
          <ChevronRight size={12} aria-hidden />
          {i === chain.length - 1 ? <span className="font-semibold text-neutral-800">{f.name}</span>
            : <button type="button" onClick={() => onOpen(Number(f.id))} className="hover:text-primary-600 hover:underline">{f.name}</button>}
        </span>
      ))}
    </nav>
  );
}

/**
 * The folder tree: Home, then each folder with its file count; the current one highlighted.
 * `onDrop`: files or folders dragged from the grid are moved into the folder they are dropped on.
 */
export function FolderTree({ folders, current, homeCount, onOpen, onDrop, dragging }: {
  folders: FolderRow[];
  current: number | null;
  homeCount?: number | null;
  onOpen: (id: number | null) => void;
  onDrop?: (to: number | null) => void;
  dragging?: string | null;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [over, setOver] = useState<string | null>(null);
  // Open the branch of the current folder.
  useEffect(() => {
    let cur = current === null ? undefined : folders.find((f) => Number(f.id) === current);
    const next: Record<string, boolean> = {};
    let hops = 0;
    while (cur && hops < 50) {
      const p = cur.parent_id;
      if (p !== null) next[String(p)] = true;
      cur = p === null ? undefined : folders.find((f) => Number(f.id) === p);
      hops += 1;
    }
    if (Object.keys(next).length) setOpen((o) => ({ ...o, ...next }));
  }, [current, folders.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const children = (parent: number | null) => folders.filter((f) => (f.parent_id ?? null) === parent);
  const dropProps = (key: string, to: number | null) => onDrop ? {
    onDragOver: (e: React.DragEvent) => { if (dragging) { e.preventDefault(); setOver(key); } },
    onDragLeave: () => setOver((o) => (o === key ? null : o)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); if (dragging) onDrop(to); },
  } : {};
  const rowCls = (active: boolean, key: string) =>
    `flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-sm ${over === key ? "bg-primary-100 ring-2 ring-primary-600" : active ? "bg-primary-100 font-semibold text-primary-700" : "text-neutral-800 hover:bg-neutral-100"}`;

  function Branch({ parent, depth }: { parent: number | null; depth: number }): ReactNode {
    return children(parent).map((f) => {
      const id = Number(f.id);
      const kids = children(id).length > 0;
      const isOpen = open[f.id] ?? false;
      return (
        <li key={f.id}>
          <div className="flex items-center" style={{ paddingLeft: depth * 12 }}>
            <button type="button" aria-label={isOpen ? `Collapse ${f.name}` : `Expand ${f.name}`} disabled={!kids}
              onClick={() => setOpen((o) => ({ ...o, [f.id]: !isOpen }))}
              className={`flex h-6 w-5 shrink-0 items-center justify-center text-neutral-500 ${kids ? "" : "invisible"}`}>
              {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
            <button type="button" onClick={() => onOpen(id)} className={rowCls(current === id, f.id)} aria-current={current === id ? "page" : undefined} {...dropProps(f.id, id)}>
              {current === id ? <FolderOpen size={14} className="shrink-0 text-primary-600" /> : <Folder size={14} className="shrink-0 text-neutral-500" />}
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="text-xs tabular-nums text-neutral-500">{f.file_count ?? 0}</span>
            </button>
          </div>
          {kids && isOpen && <ul>{Branch({ parent: id, depth: depth + 1 })}</ul>}
        </li>
      );
    });
  }

  return (
    <nav aria-label="Media Library folders" className="flex flex-col gap-1">
      <h2 className="px-2 text-xs font-semibold uppercase text-neutral-500">Folders</h2>
      <ul className="flex flex-col gap-0.5">
        <li>
          <button type="button" onClick={() => onOpen(null)} className={rowCls(current === null, "home")} aria-current={current === null ? "page" : undefined} {...dropProps("home", null)}>
            <House size={14} className="shrink-0 text-neutral-500" />
            <span className="flex-1">Home</span>
            {homeCount !== undefined && homeCount !== null && <span className="text-xs tabular-nums text-neutral-500">{homeCount}</span>}
          </button>
        </li>
        {Branch({ parent: null, depth: 0 })}
      </ul>
    </nav>
  );
}

/** The search box with "This folder / Everywhere". */
export function SearchBox({ value, everywhere, onChange, onScope, showScope = true }: {
  value: string;
  everywhere: boolean;
  onChange: (v: string) => void;
  onScope: (everywhere: boolean) => void;
  showScope?: boolean;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  // Ask the server once typing pauses.
  useEffect(() => {
    if (text === value) return;
    const h = setTimeout(() => onChange(text), 300);
    return () => clearTimeout(h);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const seg = (on: boolean) => `px-2.5 py-1 text-xs font-semibold ${on ? "bg-neutral-800 text-white" : "text-neutral-600 hover:bg-neutral-100"}`;
  return (
    <div className="flex items-center gap-2">
      <div className="relative w-64 max-w-full">
        <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-500" aria-hidden />
        <input type="search" aria-label="Search for an asset" placeholder="Search for an asset" value={text}
          onChange={(e) => setText(e.target.value)} className={`${inputCls} py-1.5 pl-8`} />
        {text && (
          <button type="button" aria-label="Clear search" onClick={() => { setText(""); onChange(""); }}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-800"><X size={14} /></button>
        )}
      </div>
      {showScope && (
        <div role="radiogroup" aria-label="Search in" className="inline-flex overflow-hidden rounded border border-neutral-200 bg-neutral-0">
          <button type="button" role="radio" aria-checked={!everywhere} className={seg(!everywhere)} onClick={() => onScope(false)}>This folder</button>
          <button type="button" role="radio" aria-checked={everywhere} className={seg(everywhere)} onClick={() => onScope(true)}>Everywhere</button>
        </div>
      )}
    </div>
  );
}

/** Type chips (toggle), for the toolbar's filter and the picker. `fixed`: only these kinds exist. */
export function KindChips({ value, onChange, only }: { value: Kind[]; onChange: (v: Kind[]) => void; only?: Kind[] }) {
  const kinds = KINDS.filter((k) => !only || only.includes(k.kind));
  return (
    <div role="group" aria-label="Type" className="flex flex-wrap gap-1.5">
      {kinds.map((k) => {
        const on = value.includes(k.kind);
        return (
          <button key={k.kind} type="button" aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== k.kind) : [...value, k.kind])}
            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${on ? "border-primary-600 bg-primary-100 text-primary-700" : "border-neutral-200 bg-neutral-0 text-neutral-600 hover:border-neutral-500"}`}>
            {k.label}
          </button>
        );
      })}
    </div>
  );
}

export function SortSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <SimpleSelect ariaLabel="Sort" value={value} onChange={onChange}
      options={SORTS.map((s) => ({ value: s.key, label: `Sort: ${s.label}` }))} />
  );
}

export function DateSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <SimpleSelect ariaLabel="Uploaded" value={value || "any"} onChange={(v) => onChange(v === "any" ? "" : v)}
      options={[{ value: "any", label: "Uploaded: any time" }, ...DATE_RANGES.map((d) => ({ value: d.key, label: `Uploaded: ${d.label}` }))]} />
  );
}

export function UsageSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <SimpleSelect ariaLabel="Usage" value={value || "any"} onChange={(v) => onChange(v === "any" ? "" : v)}
      options={[{ value: "any", label: "Usage: all" }, { value: "used", label: "Usage: used" }, { value: "unused", label: "Usage: unused" }]} />
  );
}

/** Skeleton cards while the first page loads. */
export function GridSkeleton({ n = 10 }: { n?: number }) {
  return (
    <div aria-label="Loading assets" className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
      {Array.from({ length: n }, (_, i) => <div key={i} className="h-44 animate-pulse rounded-md border border-neutral-150 bg-neutral-100" />)}
    </div>
  );
}

export const FilesObserver = observer(({ children }: { children: () => ReactNode }) => <>{children()}</>);

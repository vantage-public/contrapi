import { Dialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { observer, useWindow } from "@vantage-ui/client/react";
import { FileText, Layers, Search } from "lucide-react";
import { useEffect, useState, type KeyboardEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { CONTENT_TYPES, typePath, type ContentType } from "../contentTypes";
import { entityOf, useDb, type ContentRow } from "../db";
import { EntryPreview } from "./EntryPreview";

const OPEN_EVENT = "contrapi:palette";
export const openPalette = () => window.dispatchEvent(new Event(OPEN_EVENT));

const PER_TYPE = 5;

type Item =
  | { kind: "type"; t: ContentType }
  | { kind: "entry"; t: ContentType; row: ContentRow };

/**
 * ⌘K / Ctrl+K: jump to a content type by its display name, or to an entry by its title
 * (each type's title column, current locale, at most 5 per type: one `like` read per type).
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [active, setActive] = useState(0);
  const [hits, setHits] = useState<Record<string, ContentRow[]>>({});
  const [entry, setEntry] = useState<{ t: ContentType; row: ContentRow } | null>(null);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const locale = params.get("locale") ?? "en";

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    const h = setTimeout(() => setDebounced(query.trim()), 200);
    return () => clearTimeout(h);
  }, [query]);

  // Types: a fixed list of 12 in the page. Entries: read from the server below.
  const q = query.trim().toLowerCase();
  const searching = debounced.length >= 2;
  const items: Item[] = [
    ...CONTENT_TYPES.filter((t) => t.displayName.toLowerCase().includes(q)).map((t) => ({ kind: "type" as const, t })),
    ...(searching
      ? CONTENT_TYPES.flatMap((t) => (hits[t.key] ?? []).map((row) => ({ kind: "entry" as const, t, row })))
      : []),
  ];

  function close() {
    setOpen(false);
    setQuery("");
    setDebounced("");
    setActive(0);
    setHits({});
  }

  function go(i: number) {
    const item = items[i];
    if (!item) return;
    navigate(typePath(item.t, locale));
    if (item.kind === "entry") setEntry({ t: item.t, row: item.row });
    close();
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    if (e.key === "Enter") { e.preventDefault(); go(active); }
  }

  return (
    <>
      <Dialog.Root open={open} onOpenChange={(d) => (d.open ? setOpen(true) : close())}>
        <Portal>
          <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
          <Dialog.Positioner className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh]">
            <Dialog.Content className="w-full max-w-lg overflow-hidden rounded-lg bg-neutral-0 shadow-xl">
              <Dialog.Title className="sr-only">Go to a content type or an entry</Dialog.Title>
              <label className="flex items-center gap-2 border-b border-neutral-150 px-4 text-neutral-500">
                <Search size={16} />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setActive(0); }}
                  onKeyDown={onKeyDown}
                  placeholder="Go to a content type or an entry…"
                  aria-label="Search types and entries"
                  className="w-full py-3 text-base text-neutral-800 outline-none"
                />
              </label>
              {open && searching &&
                CONTENT_TYPES.map((t) => (
                  <EntryHits
                    key={t.key}
                    t={t}
                    q={debounced}
                    locale={locale}
                    onHits={(rows) => setHits((h) => ({ ...h, [t.key]: rows }))}
                  />
                ))}
              <ul className="max-h-96 overflow-auto py-2">
                {items.length === 0 && (
                  <li className="px-4 py-2 text-neutral-500">{searching ? "Nothing matches" : "No content type matches"}</li>
                )}
                {items.map((item, i) => {
                  const first = item.kind === "entry" && (i === 0 || items[i - 1]?.kind !== "entry" || items[i - 1]?.t !== item.t);
                  return (
                    <li key={item.kind === "type" ? `t:${item.t.key}` : `e:${item.t.key}:${item.row.id}`}>
                      {first && (
                        <div className="px-4 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                          {item.t.displayName}
                        </div>
                      )}
                      <button
                        type="button"
                        onMouseEnter={() => setActive(i)}
                        onClick={() => go(i)}
                        className={`flex w-full items-center gap-3 px-4 py-2 text-left ${i === active ? "bg-primary-100 text-primary-700" : ""}`}
                      >
                        {item.kind === "type" ? (
                          <>
                            {item.t.kind === "collection" ? <Layers size={16} /> : <FileText size={16} />}
                            <span className="flex-1">{item.t.displayName}</span>
                            <span className="text-xs text-neutral-500">
                              {item.t.kind === "collection" ? "Collection type" : "Single type"}
                            </span>
                          </>
                        ) : (
                          <>
                            <FileText size={16} className="text-neutral-500" />
                            <span className="flex-1 truncate">{String(item.row[item.t.titleColumn] ?? "Untitled")}</span>
                            <span className="text-xs text-neutral-500">Entry</span>
                          </>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
      {entry && <EntryPreview t={entry.t} row={entry.row} onClose={() => setEntry(null)} />}
    </>
  );
}

/** One type's matching entries (the server filters and limits); reports them to the palette. */
const EntryHits = observer(
  ({ t, q, locale, onHits }: { t: ContentType; q: string; locale: string; onHits: (rows: ContentRow[]) => void }) => {
    const db = useDb();
    const where: Record<string, unknown> = { is_list_row: true, [t.titleColumn]: { like: q } };
    if (t.localized) where.locale = locale;
    const win = useWindow<ContentRow>(entityOf(db, t.entity).where(where).sort(t.titleColumn, "asc"), 0, PER_TYPE);
    const rows = win.items.filter((r): r is ContentRow => Boolean(r));
    const ids = rows.map((r) => r.id).join(",");
    useEffect(() => {
      onHits(rows);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ids]);
    return null;
  },
);

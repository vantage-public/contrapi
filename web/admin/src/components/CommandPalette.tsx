import { Dialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { FileText, Layers } from "lucide-react";
import { useEffect, useState, type KeyboardEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { CONTENT_TYPES, typePath } from "../contentTypes";

const OPEN_EVENT = "contrapi:palette";
export const openPalette = () => window.dispatchEvent(new Event(OPEN_EVENT));

/** ⌘K / Ctrl+K: jump to a content type by its display name. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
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

  // Picking from a fixed list of 12 types in the page, not rows from the server.
  const q = query.trim().toLowerCase();
  const matches = CONTENT_TYPES.filter((t) => t.displayName.toLowerCase().includes(q));

  function go(i: number) {
    const t = matches[i];
    if (!t) return;
    navigate(typePath(t, locale));
    setOpen(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, matches.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    if (e.key === "Enter") { e.preventDefault(); go(active); }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(d) => { setOpen(d.open); if (!d.open) { setQuery(""); setActive(0); } }}
    >
      <Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
        <Dialog.Positioner className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh]">
          <Dialog.Content className="w-full max-w-lg overflow-hidden rounded-lg bg-neutral-0 shadow-xl">
            <Dialog.Title className="sr-only">Go to a content type</Dialog.Title>
            <input
              autoFocus
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }}
              onKeyDown={onKeyDown}
              placeholder="Go to a content type…"
              className="w-full border-b border-neutral-150 px-4 py-3 text-base outline-none"
            />
            <ul className="max-h-80 overflow-auto py-2">
              {matches.length === 0 && <li className="px-4 py-2 text-neutral-500">No content type matches</li>}
              {matches.map((t, i) => (
                <li key={t.key}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => go(i)}
                    className={`flex w-full items-center gap-3 px-4 py-2 text-left ${i === active ? "bg-primary-100 text-primary-700" : ""}`}
                  >
                    {t.kind === "collection" ? <Layers size={16} /> : <FileText size={16} />}
                    <span className="flex-1">{t.displayName}</span>
                    <span className="text-xs text-neutral-500">{t.kind === "collection" ? "Collection type" : "Single type"}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

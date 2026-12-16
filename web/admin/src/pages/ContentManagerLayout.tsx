import { Search } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useParams, useSearchParams } from "react-router";
import { observer, useCollection } from "@vantage-ui/client/react";
import { COLLECTION_TYPES, SINGLE_TYPES, typePath, type ContentType } from "../contentTypes";
import { useDb } from "../db";
import { Tip } from "../components/ui";

/** Content Manager: the side panel with the type menu, and the main area. */
export function ContentManagerLayout() {
  const [filter, setFilter] = useState("");
  const [params] = useSearchParams();
  const locale = params.get("locale") ?? "en";
  // The menu narrows a fixed list of 12 types in the page; no server rows are filtered here.
  const q = filter.trim().toLowerCase();
  const match = (t: ContentType) => t.displayName.toLowerCase().includes(q);

  return (
    <>
      <aside className="flex w-60 shrink-0 flex-col border-r border-neutral-150 bg-neutral-0">
        <h2 className="px-5 pt-6 pb-4 text-lg font-semibold text-neutral-800">Content Manager</h2>
        <div className="px-4 pb-2">
          <label className="flex items-center gap-2 rounded border border-neutral-200 px-2 py-1.5 text-neutral-500 focus-within:border-primary-600">
            <Search size={14} />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search"
              aria-label="Search content types"
              className="w-full bg-transparent text-neutral-800 outline-none"
            />
          </label>
        </div>
        <nav className="overflow-auto pb-4">
          <MenuGroup title="Collection types" types={COLLECTION_TYPES.filter(match)} locale={locale} />
          <MenuGroup title="Single types" types={SINGLE_TYPES.filter(match)} locale={locale} />
        </nav>
      </aside>
      <main className="min-w-0 flex-1 overflow-auto">
        <Outlet />
      </main>
    </>
  );
}

/**
 * Entries waiting to be published, per type, in the picked locale (types without locales: their
 * one row). One live query of 22 rows for the whole menu; the menu looks each type up in it.
 */
function useWaiting(locale: string): Record<string, number> {
  const db = useDb();
  const { items } = useCollection(db.waiting_by_type.sort("type", "asc"));
  const out: Record<string, number> = {};
  for (const r of items) {
    if (!r.type || (r.locale !== null && r.locale !== locale)) continue;
    out[r.type] = r.waiting ?? 0;
  }
  return out;
}

const MenuGroup = observer(({ title, types, locale }: { title: string; types: ContentType[]; locale: string }) => {
  const { type } = useParams();
  const waiting = useWaiting(locale);
  return (
    <div className="px-3 pt-4">
      <div className="flex items-center justify-between px-2 pb-1">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-600">{title}</span>
        <span className="rounded bg-neutral-150 px-1.5 text-[11px] font-semibold text-neutral-600">{types.length}</span>
      </div>
      <ul>
        {types.map((t) => (
          <li key={t.key}>
            <NavLink
              to={typePath(t, locale)}
              className={`mt-0.5 flex items-center gap-2 rounded px-2 py-1.5 ${
                type === t.key ? "bg-primary-100 font-semibold text-primary-700" : "text-neutral-800 hover:bg-neutral-100"
              }`}
            >
              <WaitingDot count={waiting[t.key] ?? 0} />
              {t.displayName}
            </NavLink>
          </li>
        ))}
        {types.length === 0 && <li className="px-2 py-1.5 text-neutral-500">No match</li>}
      </ul>
    </div>
  );
});

/** Grey: nothing waiting. Amber: draft or modified entries not yet published. */
function WaitingDot({ count }: { count: number }) {
  const label = count > 0 ? `${count} ${count === 1 ? "entry" : "entries"} not published yet` : "Nothing waiting";
  return (
    <Tip label={label}>
      <span
        role="img"
        aria-label={label}
        className={`h-2 w-2 shrink-0 rounded-full ${count > 0 ? "bg-amber-500" : "bg-neutral-200"}`}
      />
    </Tip>
  );
}

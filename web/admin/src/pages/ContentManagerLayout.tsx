import { Search } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useParams, useSearchParams } from "react-router";
import { COLLECTION_TYPES, SINGLE_TYPES, typePath, type ContentType } from "../contentTypes";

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

function MenuGroup({ title, types, locale }: { title: string; types: ContentType[]; locale: string }) {
  const { type } = useParams();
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
              <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" />
              {t.displayName}
            </NavLink>
          </li>
        ))}
        {types.length === 0 && <li className="px-2 py-1.5 text-neutral-500">No match</li>}
      </ul>
    </div>
  );
}

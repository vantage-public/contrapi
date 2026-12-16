import { Languages, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useParams, useSearchParams } from "react-router";
import { observer, useCollection, useCount } from "@vantage-ui/client/react";
import { COLLECTION_TYPES, SINGLE_TYPES, typePath, type ContentType } from "../contentTypes";
import { useDb } from "../db";
import { useLocales } from "../locales";
import { TODO_STATES } from "../translations";
import { Tip } from "../components/ui";

/** Content Manager: the side panel with the type menu, and the main area. */
export const ContentManagerLayout = observer(() => {
  const [filter, setFilter] = useState("");
  const [params, setParams] = useSearchParams();
  const { defaultCode, has, loaded } = useLocales();
  const asked = params.get("locale");
  const locale = asked && (has(asked) || !loaded) ? asked : defaultCode;
  // A `?locale=` that isn't configured (deleted, or typed) goes to the default (Strapi's
  // LocalePickerAction); the worklist's `locale` is a target and checks its own.
  const { pathname } = useLocation();
  useEffect(() => {
    if (loaded && asked && !has(asked) && !pathname.endsWith("/translations")) {
      const next = new URLSearchParams(params);
      next.set("locale", defaultCode);
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, asked, has(asked ?? ""), defaultCode, pathname]);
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
          <TranslationsLink />
        </nav>
      </aside>
      <main className="min-w-0 flex-1 overflow-auto">
        <Outlet />
      </main>
    </>
  );
});

/**
 * "Translations" (ours, 07 Q4): the translator's worklist, with what is left to do in each
 * non-default locale ("fr 12"): one count per locale, live.
 */
const TranslationsLink = observer(() => {
  const { locales, defaultCode } = useLocales();
  const { pathname } = useLocation();
  const others = locales.filter((l) => l.code !== defaultCode);
  const active = pathname.startsWith("/content-manager/translations");
  return (
    <div className="px-3 pt-4">
      <NavLink
        to="/content-manager/translations"
        className={`flex items-center gap-2 rounded px-2 py-1.5 ${
          active ? "bg-primary-100 font-semibold text-primary-700" : "font-semibold text-neutral-800 hover:bg-neutral-100"
        }`}
      >
        <Languages size={14} className="shrink-0" />
        <span className="flex-1">Translations</span>
        {others.map((l) => <TodoCount key={l.code} code={l.code} name={l.name} />)}
      </NavLink>
    </div>
  );
});

const TodoCount = observer(({ code, name }: { code: string; name: string }) => {
  const db = useDb();
  const { count } = useCount(db.translation_todo.where({ locale: code, state: [...TODO_STATES] }));
  if (!count) return null;
  return (
    <Tip label={`${count} to translate or update in ${name}`}>
      <span className="whitespace-nowrap rounded-full border border-neutral-200 px-1.5 text-[11px] font-semibold text-neutral-600">
        {code} {count}
      </span>
    </Tip>
  );
});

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

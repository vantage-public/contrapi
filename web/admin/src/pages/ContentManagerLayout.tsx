import { Languages, ListChecks, Search, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useParams, useSearchParams } from "react-router";
import { observer, useCollection, useCount } from "@vantage-ui/client/react";
import { COLLECTION_TYPES, SINGLE_TYPES, typePath, type ContentType } from "../contentTypes";
import { useDb } from "../db";
import { useLocales } from "../locales";
import { TODO_STATES } from "../translations";
import { Tip } from "../components/ui";
import { has, hasKnownRole, mayPublish, mayPublishIn, mayTranslate, publishLocales, translatorLocales, usePerson } from "../person";
import { NoPermissions } from "../components/NoPermissions";
import { useReviewTypes } from "../review";

/** Content Manager: the side panel with the type menu, and the main area. */
export const ContentManagerLayout = observer(() => {
  const [filter, setFilter] = useState("");
  const [params, setParams] = useSearchParams();
  const person = usePerson();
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
          <ToPublishLink />
        </nav>
      </aside>
      <main className="min-w-0 flex-1 overflow-auto">
        {/* Chunk 09: a person with no role the rules know reads nothing: say so, in plain words. */}
        {person && !hasKnownRole(person) ? <NoPermissions kind="noRole" /> : <Outlet />}
      </main>
    </>
  );
});

/**
 * "Translations" (ours, 07 Q4): the translator's worklist, with what is left to do in each
 * non-default locale ("fr 12"): one count per locale, live. Chunk 09: shown to the roles that
 * translate (not a reviewer alone); the counts for translators are their languages only, for
 * editors and super admins every language, for authors none.
 */
const TranslationsLink = observer(() => {
  const { locales, defaultCode } = useLocales();
  const person = usePerson();
  const { pathname } = useLocation();
  if (!mayTranslate(person)) return null;
  const mine = translatorLocales(person);
  const all = has(person, "editor") || has(person, "super_admin");
  const others = locales.filter((l) => l.code !== defaultCode && (all || mine.includes(l.code)));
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

/**
 * "To publish" (chunk 09): the review queue, for people who may publish in some language, with
 * how many entries wait for them (in their languages when limited).
 */
const ToPublishLink = observer(() => {
  const person = usePerson();
  const workflows = Object.keys(useReviewTypes()).length > 0;
  if (!person || !hasKnownRole(person)) return null;
  // Mounted only once the person is known and publishes somewhere: no count before that.
  if (mayPublish(person)) return <ToPublishEntry />;
  // Chunk 12 (Q7): with a review workflow, everyone else gets the page as "Review" (its In
  // review tab only), with no count: the dot means "something for you to do now".
  return workflows ? <ReviewEntry /> : null;
});

const ReviewEntry = observer(() => {
  const { pathname } = useLocation();
  const active = pathname.startsWith("/content-manager/review");
  return (
    <div className="px-3 pt-1">
      <NavLink to="/content-manager/review" className={`flex items-center gap-2 rounded px-2 py-1.5 ${
        active ? "bg-primary-100 font-semibold text-primary-700" : "font-semibold text-neutral-800 hover:bg-neutral-100"}`}>
        <ListChecks size={14} className="shrink-0" />
        <span className="flex-1">Review</span>
      </NavLink>
    </div>
  );
});

const ToPublishEntry = observer(() => {
  const db = useDb();
  const person = usePerson();
  const { pathname } = useLocation();
  // Chunk 12: only entries that may be published now (the required stage) count. Summed from the
  // menu dots' live collection (the same description, so no query of its own): a count alone
  // wasn't re-asked when a stage moved on a page with no queue list open (the edit view).
  const { items, loadState } = useCollection(db.waiting_by_type.sort("type", "asc"));
  const langs = publishLocales(person);
  // queueWhere's `locale in langs` for a person limited to languages (rows without a locale out).
  const count = loadState === "loading" && items.length === 0 ? null
    : items.reduce((n, r) => n + (langs === null || (r.locale !== null && langs.includes(r.locale)) ? r.ready ?? 0 : 0), 0);
  const active = pathname.startsWith("/content-manager/review");
  return (
    <div className="px-3 pt-1">
      <NavLink
        to="/content-manager/review"
        className={`flex items-center gap-2 rounded px-2 py-1.5 ${
          active ? "bg-primary-100 font-semibold text-primary-700" : "font-semibold text-neutral-800 hover:bg-neutral-100"
        }`}
      >
        <Send size={14} className="shrink-0" />
        <span className="flex-1">To publish</span>
        {count !== null && (
          <Tip label={`${count} ${count === 1 ? "entry" : "entries"} waiting to be published`}>
            <span className="rounded-full border border-neutral-200 px-1.5 text-[11px] font-semibold text-neutral-600">{count}</span>
          </Tip>
        )}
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
 * The menu's dots, "waiting for you" (chunk 09, Q7), per type in the picked locale (types
 * without locales: their one row), from one live query (waiting_by_type, a row per type, locale
 * and creator with something waiting):
 * - publishing roles (super admin, editor, reviewer; a translator in their languages): the
 *   type's entries waiting to be published, where they may publish;
 * - authors: their own Draft or Modified entries of the type.
 * Translators also get the type's translations to do (TypeTodo). The tooltip lists each count.
 */
type Waiting = { all: number; mine: number };
function useWaiting(locale: string): Record<string, Waiting> {
  const db = useDb();
  const person = usePerson();
  const { items } = useCollection(db.waiting_by_type.sort("type", "asc"));
  const out: Record<string, Waiting> = {};
  for (const r of items) {
    if (!r.type || (r.locale !== null && r.locale !== locale)) continue;
    const w = (out[r.type] ??= { all: 0, mine: 0 });
    // Chunk 12: a publisher's dot counts what may be published now (`ready`: no workflow, or at
    // its required stage); an author's still counts their own drafts, whatever their stage.
    w.all += r.ready ?? 0;
    if (person?.id && r.created_by_id === person.id) w.mine += r.waiting ?? 0;
  }
  return out;
}

const MenuGroup = observer(({ title, types, locale }: { title: string; types: ContentType[]; locale: string }) => {
  const { type } = useParams();
  const waiting = useWaiting(locale);
  const person = usePerson();
  const { name } = useLocales();
  const lines = (t: ContentType, todo: number) => {
    const w = waiting[t.key] ?? { all: 0, mine: 0 };
    const out: string[] = [];
    if (has(person, "author") && w.mine > 0) out.push(`${w.mine} of your ${w.mine === 1 ? "drafts" : "drafts"}`);
    if (todo > 0) out.push(`${todo} ${todo === 1 ? "translation" : "translations"} to do`);
    const loc = t.localized ? locale : null;
    if (mayPublishIn(person, loc) && w.all > 0) {
      const limited = publishLocales(person) !== null && loc;
      const lang = limited ? `${name(loc).replace(/ \(.*\)$/, "")} ` : "";
      out.push(`${w.all} ${lang}${w.all === 1 ? "entry" : "entries"} waiting to be published`);
    }
    return out;
  };
  const translatesHere = translatorLocales(person).includes(locale);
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
              {translatesHere && t.localized ? <TypeTodoDot t={t} locale={locale} lines={lines} /> : <WaitingDot lines={lines(t, 0)} />}
              {t.displayName}
            </NavLink>
          </li>
        ))}
        {types.length === 0 && <li className="px-2 py-1.5 text-neutral-500">No match</li>}
      </ul>
    </div>
  );
});

/** A translator's dot on a localized type: its translations to do in the picked language too. */
const TypeTodoDot = observer(({ t, locale, lines }: { t: ContentType; locale: string; lines: (t: ContentType, todo: number) => string[] }) => {
  const db = useDb();
  const { count } = useCount(db.translation_todo.where({ type: t.key, locale, state: [...TODO_STATES] }));
  return <WaitingDot lines={lines(t, count ?? 0)} />;
});

/** Grey: nothing waiting for you. Amber: something is; the tooltip says what, a line each. */
function WaitingDot({ lines }: { lines: string[] }) {
  const label = lines.length > 0 ? lines.join("\n") : "Nothing waiting for you";
  return (
    <Tip label={label}>
      <span
        role="img"
        aria-label={lines.length > 0 ? lines.join(", ") : label}
        className={`h-2 w-2 shrink-0 whitespace-pre-line rounded-full ${lines.length > 0 ? "bg-amber-500" : "bg-neutral-200"}`}
      />
    </Tip>
  );
}

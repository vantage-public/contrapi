import { observer, useCount, useWindow } from "@vantage-ui/client/react";
import { Columns2, Globe, Languages, Plus, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { CONTENT_TYPES, findType } from "../contentTypes";
import { useDb } from "../db";
import { fullDate, shortDate } from "../format";
import { useLocales } from "../locales";
import { has, translatorLocales, usePerson } from "../person";
import { STATE_CLASS, STATE_LABEL, TODO_STATES, createLocalePath, translatePath, type TranslationState } from "../translations";
import { Pager, PageSizeSelect, SimpleSelect, Tip } from "../components/ui";

/*
 * The translator's worklist (ours, `/content-manager/translations?locale=fr`): per non-default
 * locale, every entry of the default locale that is missing there, never marked translated, or
 * behind its source. One live query table (`translation_todo`); the server filters, sorts and
 * pages. A row opens the side-by-side screen. Wireframe: agents/chunks/07-translations/mockups/
 * worklist.approved.png. Spec: notes/worklist-and-outdated.md.
 */

const CHIPS: { state: TranslationState | null; label: string }[] = [
  { state: null, label: "All" },
  { state: "missing", label: "Missing" },
  { state: "not_translated", label: "Not translated" },
  { state: "outdated", label: "Outdated" },
];

export function TranslationBadge({ state }: { state: string | null | undefined }) {
  const s = (state ?? "") as TranslationState;
  if (!STATE_LABEL[s]) return <span className="text-neutral-500">-</span>;
  return <span className={`inline-block whitespace-nowrap rounded border px-2 py-0.5 text-xs font-semibold ${STATE_CLASS[s]}`}>{STATE_LABEL[s]}</span>;
}

/** The languages whose tabs this person gets (chunk 09): a translator's own (all their
 *  languages but the default); everyone else every language but the default. Convenience, not
 *  access: everyone reads every language. */
function useTabLocales() {
  const { locales, defaultCode } = useLocales();
  const person = usePerson();
  const mine = translatorLocales(person);
  const all = !has(person, "translator") || has(person, "editor") || has(person, "super_admin");
  return locales.filter((l) => l.code !== defaultCode && (all || mine.includes(l.code)));
}

export const TranslationsPage = observer(() => {
  const [params] = useSearchParams();
  const { defaultCode, name } = useLocales();
  const person = usePerson();
  const others = useTabLocales();
  const asked = params.get("locale");
  const locale = others.find((l) => l.code === asked)?.code ?? others[0]?.code ?? null;
  const limited = has(person, "translator") && !has(person, "editor") && !has(person, "super_admin");

  const header = (
    <>
      <h1 className="text-[2rem] font-semibold leading-tight text-neutral-800">Translations</h1>
      <p className="mt-1 text-neutral-600">
        What is missing or behind its source, per language. Source: {name(defaultCode)} unless a translation was filled in from another language.
      </p>
      {limited && person && person.locales.length > 0 && (
        <p className="mt-1 text-neutral-600">Your languages: {person.locales.map((c) => name(c)).join(", ")}</p>
      )}
    </>
  );

  if (limited && person && person.locales.length === 0) {
    return (
      <div className="px-10 py-8">
        {header}
        <Empty title="You have no languages assigned">
          You can read every entry, but change none. Ask an administrator to give you your languages.
        </Empty>
      </div>
    );
  }

  if (!locale) {
    return (
      <div className="px-10 py-8">
        {header}
        <Empty title="No other languages yet">
          Only {name(defaultCode)} is configured. Languages are added on the desktop admin (Settings → Locales).
        </Empty>
      </div>
    );
  }

  return <Worklist locale={locale} header={header} />;
});

const Worklist = observer(({ locale, header }: { locale: string; header: ReactNode }) => {
  const db = useDb();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { defaultCode, name } = useLocales();
  const others = useTabLocales();
  const state = (params.get("state") as TranslationState | null) ?? null;
  const type = params.get("type") ?? "";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const pageSize = Number(params.get("size")) || 20;
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) { if (v === null || v === "") next.delete(k); else next.set(k, v); }
    setParams(next, { replace: true });
  };
  const base: Record<string, unknown> = { locale, state: state ? [state] : [...TODO_STATES] };
  if (type) base.type = type;
  const coll = db.translation_todo.where(base).sort("source_updated_at", "desc");
  const win = useWindow(coll, (page - 1) * pageSize, pageSize);
  const total = win.lengthExact ? win.length : null;
  // The open list's own total stands in for its chip's and tab's counts (no second query).
  const allKnown = state === null ? total : null;
  const rows = win.items;
  const source = name(defaultCode);

  return (
    <div className="px-10 py-8">
      {header}
      <div role="tablist" aria-label="Language" className="mt-6 flex gap-1 border-b border-neutral-150">
        {others.map((l) => (
          <button
            key={l.code}
            role="tab"
            type="button"
            aria-selected={l.code === locale}
            onClick={() => update({ locale: l.code, page: null })}
            className={`-mb-px flex items-center gap-2 rounded-t border px-4 py-2 font-semibold ${
              l.code === locale ? "border-neutral-150 border-b-neutral-0 bg-neutral-0 text-neutral-800" : "border-transparent text-neutral-600 hover:text-neutral-800"
            }`}
          >
            {l.name}{" "}
            {l.code === locale && state === null
              ? <span className="rounded-full border border-neutral-200 px-1.5 text-xs tabular-nums">{allKnown ?? "…"}</span>
              : <TabCount code={l.code} type={type} />}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {CHIPS.map((c) => (
          <button
            key={c.label}
            type="button"
            aria-pressed={state === c.state}
            onClick={() => update({ state: c.state, page: null })}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold ${
              state === c.state ? "border-primary-600 bg-primary-100 text-primary-700" : "border-neutral-200 bg-neutral-0 text-neutral-700 hover:border-neutral-500"
            }`}
          >
            {c.label}{" "}
            {c.state === state
              ? <span className="tabular-nums">({win.lengthExact ? win.length : "…"})</span>
              : <ChipCount locale={locale} state={c.state} type={type} />}
          </button>
        ))}
        <div className="flex-1" />
        <SimpleSelect
          ariaLabel="Content type"
          value={type || "all"}
          onChange={(v) => update({ type: v === "all" ? null : v, page: null })}
          options={[{ value: "all", label: "All content types" },
            ...CONTENT_TYPES.filter((t) => t.localized).map((t) => ({ value: t.key, label: t.displayName }))]}
        />
      </div>

      {win.error && (
        <div role="alert" className="mt-4 flex items-center gap-3 rounded border border-red-200 bg-red-50 px-4 py-3 text-red-700">
          <span className="flex-1">Couldn't load the translations list: {win.error}</span>
          <button type="button" onClick={() => void db.reconnect()} className="flex items-center gap-1 rounded border border-red-300 bg-neutral-0 px-3 py-1 font-semibold hover:border-red-500">
            <RefreshCw size={14} /> Try again
          </button>
        </div>
      )}

      {/* Narrow (below 60rem of card): the content type goes above the title and "Translated"
          under the badge, so the six columns of the wireframe fit without scrolling sideways. */}
      <div className="@container mt-4 overflow-x-auto rounded-md bg-neutral-0 shadow-sm">
        <table className="w-full min-w-[34rem] table-fixed border-collapse text-left">
          <thead>
            <tr className="border-b border-neutral-150 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
              <th className="hidden h-10 w-36 px-4 @[60rem]:table-cell">Content type</th>
              <th className="h-10 px-4">Entry ({source})</th>
              <th className="w-36 px-4">Translation</th>
              <th className="w-32 px-4">{source.replace(/ \(.*\)$/, "")} changed</th>
              <th className="hidden w-40 px-4 @[60rem]:table-cell">Translated</th>
              <th className="w-44 px-4 @[60rem]:w-60" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {!win.settled && rows.length === 0 && Array.from({ length: 3 }, (_, i) => (
              <tr key={i} className="border-b border-neutral-150"><td colSpan={6} className="h-12 px-4"><div className="h-3 w-1/3 animate-pulse rounded bg-neutral-150" /></td></tr>
            ))}
            {rows.map((r, i) => {
              if (!r) return <tr key={`p${i}`} className="h-12 border-b border-neutral-150"><td colSpan={6} className="px-4 text-neutral-500">…</td></tr>;
              const t = findType(r.type ?? "");
              if (!t) return null;
              const doc = String(r.document_id ?? "");
              const open = () => navigate(translatePath(t, doc, locale, r.source_locale !== defaultCode ? r.source_locale : null));
              const missing = r.state === "missing";
              return (
                <tr key={r.id} onClick={open} className="cursor-pointer border-b border-neutral-150 last:border-b-0 hover:bg-neutral-100">
                  <td className="hidden px-4 py-3 align-top text-neutral-800 @[60rem]:table-cell">{t.displayName}</td>
                  <td className="px-4 py-3 align-top">
                    <div className="text-xs text-neutral-600 @[60rem]:hidden">{t.displayName}</div>
                    <div className="line-clamp-2 font-semibold text-neutral-800" title={r.title ?? ""}>{r.title || "Untitled"}</div>
                    {r.target_title && r.target_title !== r.title && (
                      <div className="truncate text-sm text-neutral-600" title={r.target_title}>{r.target_title}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <TranslationBadge state={r.state} />
                    {r.translated_at && !missing && (
                      <div className="mt-1 text-xs text-neutral-600 @[60rem]:hidden">
                        Translated {shortDate(r.translated_at)}{r.translated_by_name ? ` by ${r.translated_by_name}` : ""}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 align-top text-neutral-800">
                    <Tip label={fullDate(r.source_updated_at)}><span>{shortDate(r.source_updated_at)}</span></Tip>
                  </td>
                  <td className="hidden px-4 py-3 align-top text-neutral-800 @[60rem]:table-cell">
                    {r.translated_at && !missing ? (
                      <>
                        <Tip label={fullDate(r.translated_at)}><span>{shortDate(r.translated_at)}</span></Tip>
                        <div className="text-sm text-neutral-600">{r.translated_by_name ? `by ${r.translated_by_name}` : "(seed)"}</div>
                      </>
                    ) : <span className="text-neutral-500">-</span>}
                  </td>
                  <td className="px-4 py-3 align-top" onClick={(e) => e.stopPropagation()}>
                    {missing ? (
                      <div className="flex flex-wrap gap-1">
                        <button type="button" onClick={() => navigate(createLocalePath(t, doc, locale))} className={btn}>
                          <Plus size={14} /> Create
                        </button>
                        <button type="button" onClick={() => navigate(createLocalePath(t, doc, locale, r.source_locale ?? defaultCode))} className={btn}>
                          <Globe size={14} /> Fill in<span className="hidden @[60rem]:inline"> from {name(r.source_locale ?? defaultCode)}</span>
                        </button>
                      </div>
                    ) : (
                      <button type="button" onClick={open} className={btn}><Columns2 size={14} /> Translate<span className="hidden @[60rem]:inline"> side by side</span></button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {win.settled && !win.error && rows.length === 0 && (
          state || type ? (
            <div className="py-12 text-center text-neutral-600">
              <p className="font-semibold text-neutral-800">Nothing here</p>
              <button type="button" onClick={() => update({ state: null, type: null, page: null })} className="mt-2 text-primary-600 hover:underline">Show everything</button>
            </div>
          ) : (
            <Empty title={`Everything in ${name(locale)} is up to date`} bare>
              Nothing is missing, and no {source} entry changed since it was last translated.
            </Empty>
          )
        )}
      </div>

      {total !== null && total > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <span className="text-neutral-600">{total} {total === 1 ? "entry" : "entries"}</span>
          <div className="flex items-center gap-3">
            <span className="text-neutral-600">Rows per page</span>
            <PageSizeSelect value={pageSize} onChange={(n) => update({ size: String(n), page: null })} />
            {total > pageSize && <Pager total={total} pageSize={pageSize} page={page} onPage={(p) => update({ page: String(p) })} />}
          </div>
        </div>
      )}
    </div>
  );
});

const btn = "flex items-center gap-1 whitespace-nowrap rounded border border-neutral-200 bg-neutral-0 px-2 py-1 text-sm font-semibold text-neutral-800 hover:border-neutral-500";

/** What is left in one locale (the tab's pill); the same count as the menu's. */
const TabCount = observer(({ code, type }: { code: string; type: string }) => {
  const db = useDb();
  const where: Record<string, unknown> = { locale: code, state: [...TODO_STATES] };
  if (type) where.type = type;
  const { count } = useCount(db.translation_todo.where(where));
  return <span className="rounded-full border border-neutral-200 px-1.5 text-xs tabular-nums">{count ?? "…"}</span>;
});

const ChipCount = observer(({ locale, state, type }: { locale: string; state: TranslationState | null; type: string }) => {
  const db = useDb();
  const where: Record<string, unknown> = { locale, state: state ? [state] : [...TODO_STATES] };
  if (type) where.type = type;
  const { count } = useCount(db.translation_todo.where(where));
  return <span className="tabular-nums">({count ?? "…"})</span>;
});

function Empty({ title, children, bare }: { title: string; children: ReactNode; bare?: boolean }) {
  return (
    <div className={`${bare ? "" : "mt-6 rounded-md border border-dashed border-neutral-200 bg-neutral-0"} flex flex-col items-center gap-2 px-6 py-14 text-center`}>
      <Languages size={40} className="text-primary-200" />
      <p className="font-semibold text-neutral-800">{title}</p>
      <p className="text-neutral-600">{children}</p>
    </div>
  );
}

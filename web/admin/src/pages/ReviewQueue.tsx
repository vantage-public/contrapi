import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { observer, useCount, useWindow } from "@vantage-ui/client/react";
import { CONTENT_TYPES, findType, type ContentType } from "../contentTypes";
import { useDb, type ContentRow } from "../db";
import { useLocales } from "../locales";
import { hasKnownRole, mayPublish, publishLocales, usePerson, usePersonError, useEntryActions } from "../person";
import { NoPermissions } from "../components/NoPermissions";
import { BulkPublishDialog } from "../components/BulkPublish";
import { showToast } from "../components/Toaster";
import { SimpleSelect, StatusBadge, Tip } from "../components/ui";
import {
  EmptyBox, LoadError, LocaleChip, entryHref, edited, rowKey, typeLabel, type QueueRow,
} from "../components/Worklist";
import { queueWhere, useLanguageNames } from "./Home";

/*
 * To publish (`/content-manager/review`, ours, chunk 09): the draft & publish entries in Draft
 * or Modified, in the languages this person may publish in, oldest edit first (Q12: waiting
 * longest on top). Filters: content type, locale, Draft / Modified chips. Publish per row (06's
 * check-then-publish dialog) where the server says this person may (record_actions), and in
 * bulk for ticked entries of one type and locale. Live: a row leaves when it is published.
 * Spec: agents/chunks/09-editorial-roles/notes/worklists.md, mockups/review-queue.html (approved).
 */

const PAGE = 50;
const DP_TYPES = CONTENT_TYPES.filter((t) => t.draftAndPublish);

/** One queue row as the 06 bulk dialog reads it (the type's title column, its status). */
const asContentRow = (t: ContentType, r: QueueRow): ContentRow =>
  ({ id: String(r.row_id), document_id: r.document_id, status: r.status, locale: r.locale, [t.titleColumn]: r.title });

/** A row's Publish: 06's dialog (the server checks the draft first, then publishes). */
export const PublishRowButton = observer(({ r, label = "Publish" }: { r: QueueRow; label?: string }) => {
  const [open, setOpen] = useState(false);
  const t = findType(r.type ?? undefined);
  if (!t) return null;
  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        className="rounded border border-neutral-200 bg-neutral-0 px-3 py-1 text-sm font-semibold text-neutral-800 hover:border-neutral-500">
        {label}
      </button>
      {open && (
        <BulkPublishDialog t={t} locale={r.locale ?? ""} rows={[asContentRow(t, r)]} onClose={() => setOpen(false)}
          onPublished={() => { setOpen(false); showToast("Published"); }} />
      )}
    </>
  );
});

export const ReviewQueue = observer(() => {
  const person = usePerson();
  const personError = usePersonError();
  if (personError) return <div className="p-8"><LoadError what="who you are" error={personError} /></div>;
  if (!person) return <p className="p-8 text-neutral-600">Loading…</p>;
  if (!hasKnownRole(person)) return <NoPermissions kind="noRole" />;
  // Authors (and anyone who publishes in no language) have no queue: the 403 state.
  if (!mayPublish(person)) return <NoPermissions kind="notFound" />;
  return <Queue />;
});

const Queue = observer(() => {
  const db = useDb();
  const person = usePerson();
  const navigate = useNavigate();
  const { locales, name } = useLocales();
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<string[]>([]);
  const [bulk, setBulk] = useState(false);
  const langs = publishLocales(person);
  const langNames = useLanguageNames(langs ?? []);
  const type = params.get("type") ?? "";
  const locale = params.get("qlocale") ?? "";
  const status = params.get("status") ?? "";
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    setParams(next, { replace: true });
    setSelected([]);
  };
  const narrow: Record<string, unknown> = {};
  if (type) narrow.type = type;
  if (locale) narrow.locale = locale;
  const base = db.entry_queue.where(queueWhere(person, narrow));
  const coll = (status ? base.where({ status }) : base).sort("content_updated_at", "asc");
  const page = useWindow(coll, 0, PAGE);
  const rows = page.items.filter(Boolean) as unknown as QueueRow[];
  const drafts = useCount(base.where({ status: "draft" })).count;
  const modified = useCount(base.where({ status: "modified" })).count;
  // Every row is Draft or Modified: "All" needs no count of its own.
  const all = drafts === null || modified === null ? null : drafts + modified;
  const actions = useEntryActions(rows.map(rowKey));
  const may = (r: QueueRow) => Boolean(actions?.[rowKey(r)]?.includes("publish_entries"));

  const picked = rows.filter((r) => selected.includes(r.id));
  const groups = new Set(picked.map((r) => `${r.type}|${r.locale ?? ""}`));
  const bulkType = picked.length > 0 && groups.size === 1 ? findType(picked[0]!.type ?? undefined) : undefined;
  const localeOptions = (langs === null ? locales : locales.filter((l) => langs.includes(l.code)))
    .map((l) => ({ value: l.code, label: l.name }));

  const chip = (value: string, label: string, n: number | null) => (
    <button type="button" key={value || "all"} onClick={() => set("status", value)} aria-pressed={status === value}
      className={`rounded-full border px-3 py-1 text-sm ${status === value ? "border-neutral-500 bg-neutral-150 font-semibold" : "border-neutral-200 bg-neutral-0 hover:border-neutral-500"}`}>
      {label} ({n ?? "…"})
    </button>
  );
  const td = "px-3 py-2 align-top";

  return (
    <div className="min-w-0 flex-1 overflow-auto">
      <div className="flex flex-col gap-4 px-8 py-8">
        <header>
          <h1 className="text-2xl font-semibold text-neutral-800">To publish</h1>
          <p className="mt-1 text-neutral-600">
            {langs === null ? "Drafts and changes not published yet. Oldest first: what has waited longest is on top." : `Your languages: ${langNames}`}
          </p>
        </header>
        <div className="flex flex-wrap items-center gap-2">
          {chip("", "All", all)}
          {chip("draft", "Draft", drafts)}
          {chip("modified", "Modified", modified)}
          <div className="flex-1" />
          <SimpleSelect ariaLabel="Content type" value={type || "all"} onChange={(v) => set("type", v === "all" ? "" : v)}
            options={[{ value: "all", label: "All content types" }, ...DP_TYPES.map((t) => ({ value: t.key, label: t.displayName }))]} />
          {localeOptions.length > 1 && (
            <SimpleSelect ariaLabel="Locale" value={locale || "all"} onChange={(v) => set("qlocale", v === "all" ? "" : v)}
              options={[{ value: "all", label: "All locales" }, ...localeOptions]} />
          )}
        </div>
        {picked.length > 0 && (
          <div className="flex items-center gap-3 rounded border border-neutral-200 bg-neutral-100 px-4 py-2">
            <span className="font-semibold">{picked.length} {picked.length === 1 ? "entry" : "entries"} selected</span>
            {bulkType && picked.every(may) ? (
              <button type="button" onClick={() => setBulk(true)} className="rounded border border-neutral-200 bg-neutral-0 px-3 py-1 text-sm font-semibold hover:border-neutral-500">Publish</button>
            ) : (
              <Tip label="Publish together entries of one content type and locale">
                <button type="button" disabled className="cursor-not-allowed rounded border border-neutral-200 bg-neutral-0 px-3 py-1 text-sm font-semibold opacity-50">Publish</button>
              </Tip>
            )}
          </div>
        )}
        {page.error ? <LoadError what="the entries waiting to be published" error={page.error} />
          : !page.settled && rows.length === 0 ? <p className="text-neutral-600">Loading…</p>
          : rows.length === 0 ? (
            <EmptyBox title="Nothing is waiting to be published" text="Every draft and change is published. New ones appear here as people save them." />
          ) : (
            <div className="overflow-x-auto rounded border border-neutral-150 bg-neutral-0">
              {/* Narrower than xl: the content type and creator go under the entry's title, so
                  Publish and Open stay in view without scrolling sideways. */}
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-neutral-150 bg-neutral-100 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                    <th className="w-10 px-3 py-2"><span className="sr-only">Select</span></th>
                    <th className="px-3 py-2">Entry</th>
                    <th className="hidden px-3 py-2 xl:table-cell">Content type</th>
                    <th className="px-3 py-2">Locale</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Last edited</th>
                    <th className="hidden px-3 py-2 xl:table-cell">Created by</th>
                    <th className="px-3 py-2"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const href = entryHref(r);
                    const on = selected.includes(r.id);
                    return (
                      <tr key={r.id} className={`cursor-pointer border-b border-neutral-150 last:border-0 hover:bg-neutral-100 ${on ? "bg-primary-100" : ""}`} onClick={() => navigate(href)}>
                        <td className={td} onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" aria-label={`Select ${r.title ?? "entry"}`} checked={on}
                            onChange={(e) => setSelected((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))} />
                        </td>
                        <td className={td}>
                          <Link to={href} onClick={(e) => e.stopPropagation()} className="hover:underline">{r.title || "Untitled"}</Link>
                          <div className="text-xs text-neutral-500 xl:hidden">{typeLabel(r)}{r.created_by_name ? ` · created by ${r.created_by_name}` : ""}</div>
                        </td>
                        <td className={`${td} hidden xl:table-cell`}>{typeLabel(r)}</td>
                        <td className={td}><Tip label={name(r.locale)}><span><LocaleChip code={r.locale} /></span></Tip></td>
                        <td className={td}><StatusBadge status={r.status} /></td>
                        <td className={td}>{edited(r, person?.id ?? null, true)}</td>
                        <td className={`${td} hidden xl:table-cell`}>{r.created_by_name ?? <Tip label="Imported entries have no creator"><span className="text-neutral-500">-</span></Tip>}</td>
                        <td className={`${td} whitespace-nowrap text-right`} onClick={(e) => e.stopPropagation()}>
                          <span className="flex justify-end gap-2">
                            {may(r) && <PublishRowButton r={r} />}
                            <Link to={href} className="rounded border border-neutral-200 bg-neutral-0 px-3 py-1 text-sm font-semibold text-neutral-800 hover:border-neutral-500">Open</Link>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!page.lengthExact || page.length > PAGE ? (
                <p className="border-t border-neutral-150 px-3 py-2 text-sm text-neutral-600">The {PAGE} that have waited longest. Narrow by content type or locale to see others.</p>
              ) : null}
            </div>
          )}
      </div>
      {bulk && bulkType && (
        <BulkPublishDialog t={bulkType} locale={picked[0]!.locale ?? ""} rows={picked.map((r) => asContentRow(bulkType, r))}
          onClose={() => setBulk(false)}
          onPublished={(docs) => { setBulk(false); setSelected([]); showToast(docs.length === 1 ? "Published" : `Published ${docs.length} entries`); }} />
      )}
    </div>
  );
});

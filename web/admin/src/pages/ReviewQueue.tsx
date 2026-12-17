import { useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { observer, useCount, useWindow } from "@vantage-ui/client/react";
import { CONTENT_TYPES, findType, type ContentType } from "../contentTypes";
import { useDb, type ContentRow } from "../db";
import { useLocales } from "../locales";
import { relativeDate, fullDate } from "../format";
import { hasKnownRole, mayPublish, publishLocales, usePerson, usePersonError, useEntryActions } from "../person";
import { NoPermissions } from "../components/NoPermissions";
import { BulkPublishDialog } from "../components/BulkPublish";
import { showToast } from "../components/Toaster";
import { SimpleSelect, StatusBadge, Tip } from "../components/ui";
import {
  EmptyBox, LoadError, LocaleChip, entryHref, edited, rowKey, typeLabel, type QueueRow,
} from "../components/Worklist";
import { MoveToMenu, StageDot, StageLabel, joinLabels, useReviewTypes, useStages, type Stage } from "../review";
import { inReviewWhere, queueWhere, useLanguageNames } from "./Home";

/*
 * To publish (`/content-manager/review`, ours, chunk 09): the draft & publish entries in Draft
 * or Modified, in the languages this person may publish in, oldest edit first (Q12: waiting
 * longest on top). Filters: content type, locale, Draft / Modified chips. Publish per row (06's
 * check-then-publish dialog) where the server says this person may (record_actions), and in
 * bulk for ticked entries of one type and locale. Live: a row leaves when it is published.
 * Spec: agents/chunks/09-editorial-roles/notes/worklists.md, mockups/review-queue.html (approved).
 *
 * Chunk 12 (Q7): two tabs once a review workflow exists. "Ready to publish" is 09's queue limited
 * to entries that may be published now (no workflow, or at its required stage). "In review" (ours)
 * lists the workflow types' drafts not there yet, across types, with chips per stage, "Assigned
 * to me", and a "Move to…" menu per row (review_options says which moves). People who may not
 * publish see the page as "Review", with the In review tab only. Both tabs are live: a move makes
 * the row change tab. Spec: agents/chunks/12-review-workflows/notes/lists-home-queue.md,
 * mockups/to-publish-stages.html (approved).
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
  const reviewTypes = useReviewTypes();
  if (personError) return <div className="p-8"><LoadError what="who you are" error={personError} /></div>;
  if (!person) return <p className="p-8 text-neutral-600">Loading…</p>;
  if (!hasKnownRole(person)) return <NoPermissions kind="noRole" />;
  const workflows = Object.keys(reviewTypes).length > 0;
  // Authors (and anyone who publishes in no language) have no queue, unless entries are reviewed.
  if (!mayPublish(person) && !workflows) return <NoPermissions kind="notFound" />;
  return <QueuePage publisher={mayPublish(person)} workflows={workflows} />;
});

const tabClass = (on: boolean) =>
  `rounded-t border border-b-0 px-4 py-1.5 font-semibold ${on ? "border-neutral-500 bg-neutral-150 text-neutral-800" : "border-neutral-200 bg-neutral-0 text-neutral-600 hover:text-neutral-800"}`;

const QueuePage = observer(({ publisher, workflows }: { publisher: boolean; workflows: boolean }) => {
  const [params, setParams] = useSearchParams();
  const tab = !publisher ? "review" : params.get("tab") === "review" && workflows ? "review" : "ready";
  const setTab = (v: string) => {
    const next = new URLSearchParams();
    if (v === "review") next.set("tab", "review");
    setParams(next, { replace: true });
  };
  const header = (tabs?: ReactNode) => (
    <header>
      <h1 className="text-2xl font-semibold text-neutral-800">{publisher ? "To publish" : "Review"}</h1>
      {tabs}
      {!publisher && <p className="mt-1 text-neutral-600">Entries on their way through review. Move yours on when they are ready.</p>}
    </header>
  );
  return (
    <div className="min-w-0 flex-1 overflow-auto">
      <div className="flex flex-col gap-4 px-8 py-8">
        {publisher && workflows ? <TabbedQueue tab={tab} onTab={setTab} header={header} />
          : <>{header()}{tab === "ready" ? <ReadyTab inReview={null} onShowReview={() => setTab("review")} /> : <InReviewTab />}</>}
      </div>
    </div>
  );
});

/** Both tabs with their counts, each counted once for the whole page (Ready's is also the
 *  menu's figure; In review's also feeds Ready's empty state and the In review tab's All chip). */
const TabbedQueue = observer(({ tab, onTab, header }: { tab: string; onTab: (v: string) => void; header: (tabs: ReactNode) => ReactNode }) => {
  const db = useDb();
  const person = usePerson();
  const readyCount = useCount(db.entry_queue.where(queueWhere(person))).count;
  const reviewCount = useCount(db.entry_queue.where(inReviewWhere())).count;
  return (
    <>
      {header(
        <div role="tablist" aria-label="Queue" className="mt-3 flex gap-1 border-b border-neutral-200">
          <button type="button" role="tab" aria-selected={tab === "ready"} className={tabClass(tab === "ready")} onClick={() => onTab("ready")}>
            Ready to publish ({readyCount ?? "…"})
          </button>
          <button type="button" role="tab" aria-selected={tab === "review"} className={tabClass(tab === "review")} onClick={() => onTab("review")}>
            In review ({reviewCount ?? "…"})
          </button>
        </div>,
      )}
      {tab === "ready" ? <ReadyTab inReview={reviewCount} onShowReview={() => onTab("review")} /> : <InReviewTab allCount={reviewCount} />}
    </>
  );
});

/** Ready to publish: 09's queue, entries that may be published now. */
const ReadyTab = observer(({ inReview, onShowReview }: { inReview: number | null; onShowReview: () => void }) => {
  const db = useDb();
  const person = usePerson();
  const navigate = useNavigate();
  const { locales, name } = useLocales();
  const reviewTypes = useReviewTypes();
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
  // Chunk 12: the rule in words ("Articles and Pages need the "Reviewed" stage before publishing.").
  const stages = useStages();
  const required = Object.entries(reviewTypes).filter(([, rt]) => rt.requiredStageId !== null);
  const requiredName = (id: string | null) => Object.values(stages).flat().find((s) => s.id === id)?.name ?? "";
  const ruleNames = [...new Set(required.map(([, rt]) => requiredName(rt.requiredStageId)))];
  const workflowCols = Object.keys(reviewTypes).length > 0;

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
    <>
      <p className="text-neutral-600">
        {langs === null ? "Drafts and changes not published yet. Oldest first: what has waited longest is on top." : `Your languages: ${langNames}`}
        {required.length > 0 && ruleNames.length === 1 && (
          <> {joinLabels(required.map(([k]) => findType(k)?.displayName ?? k))} need the "{ruleNames[0]}" stage before publishing.</>
        )}
      </p>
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
          <EmptyBox title="Nothing is waiting to be published" text="Every draft and change is published. New ones appear here as people save them.">
            {inReview ? (
              <button type="button" onClick={onShowReview} className="text-sm font-semibold text-primary-600 hover:underline">
                {inReview} {inReview === 1 ? "entry is" : "entries are"} still in review
              </button>
            ) : null}
          </EmptyBox>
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
                  {workflowCols && <th className="px-3 py-2">Review stage</th>}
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
                      {workflowCols && <td className={td}><StageLabel name={r.review_stage_name} color={r.review_stage_color} /></td>}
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
      {bulk && bulkType && (
        <BulkPublishDialog t={bulkType} locale={picked[0]!.locale ?? ""} rows={picked.map((r) => asContentRow(bulkType, r))}
          onClose={() => setBulk(false)}
          onPublished={(docs) => { setBulk(false); setSelected([]); showToast(docs.length === 1 ? "Published" : `Published ${docs.length} entries`); }} />
      )}
    </>
  );
});

/** "2 days · Arthur Author": how long the entry has been in its stage, and who moved it there. */
export function inStageSince(r: QueueRow) {
  if (!r.stage_changed_at) return <Tip label="Never moved: in the workflow's first stage since it was created"><span className="text-neutral-500">–</span></Tip>;
  return (
    <Tip label={fullDate(r.stage_changed_at)}>
      <span>{relativeDate(r.stage_changed_at).replace(/ ago$/, "")}{r.stage_changed_by_name ? ` · ${r.stage_changed_by_name}` : ""}</span>
    </Tip>
  );
}

/** In review (ours): workflow entries not at the required stage, longest in their stage first. */
const InReviewTab = observer(({ allCount: shared }: { allCount?: number | null }) => {
  const db = useDb();
  const person = usePerson();
  const navigate = useNavigate();
  const { locales, name } = useLocales();
  const reviewTypes = useReviewTypes();
  const stagesBy = useStages();
  const [params, setParams] = useSearchParams();
  const type = params.get("type") ?? "";
  const locale = params.get("qlocale") ?? "";
  const stage = params.get("stage") ?? "";
  const mine = params.get("assigned") === "me";
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    setParams(next, { replace: true });
  };
  const narrow: Record<string, unknown> = {};
  if (type) narrow.type = type;
  if (locale) narrow.locale = locale;
  const base = db.entry_queue.where(inReviewWhere(narrow));
  let coll = base;
  if (stage) coll = coll.where({ review_stage_id: Number(stage) });
  if (mine) coll = coll.where({ assignee_id: person?.id ?? "-" });
  const page = useWindow(coll.sort("stage_changed_at", "asc"), 0, PAGE);
  const rows = page.items.filter(Boolean) as unknown as QueueRow[];
  // All: the page's In review count when nothing narrows it (counted once, by TabbedQueue);
  // otherwise its own count (OwnCount), or for the Review page the window's total.
  const narrowed = Boolean(type || locale);
  const mineCount = useCount(base.where({ assignee_id: person?.id ?? "-" })).count;
  // The chips: the stages before the required one of the workflows in use (one workflow in the
  // seed; several workflows list each one's stages).
  const workflowIds = [...new Set(Object.values(reviewTypes).map((rt) => rt.workflowId))];
  const chipStages: Stage[] = workflowIds.flatMap((w) => {
    const req = Object.values(reviewTypes).find((rt) => rt.workflowId === w)?.requiredStageId;
    return (stagesBy[w] ?? []).filter((s) => s.id !== req);
  });
  const typeOptions = DP_TYPES.filter((t) => reviewTypes[t.key]);
  const td = "px-3 py-2 align-top";
  const chipCls = (on: boolean) =>
    `flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${on ? "border-neutral-500 bg-neutral-150 font-semibold" : "border-neutral-200 bg-neutral-0 hover:border-neutral-500"}`;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={!stage && !mine} className={chipCls(!stage && !mine)} onClick={() => { const n = new URLSearchParams(params); n.delete("stage"); n.delete("assigned"); setParams(n, { replace: true }); }}>
          All ({shared !== undefined && !narrowed ? shared ?? "…" : <OwnCount where={inReviewWhere(narrow)} />})
        </button>
        {chipStages.map((s) => <StageChip key={s.id} s={s} on={stage === s.id} where={inReviewWhere({ ...narrow, review_stage_id: Number(s.id) })} onClick={() => set("stage", stage === s.id ? "" : s.id)} cls={chipCls} />)}
        <button type="button" aria-pressed={mine} className={chipCls(mine)} onClick={() => set("assigned", mine ? "" : "me")}>
          Assigned to me ({mineCount ?? "…"})
        </button>
        <div className="flex-1" />
        {typeOptions.length > 1 && (
          <SimpleSelect ariaLabel="Content type" value={type || "all"} onChange={(v) => set("type", v === "all" ? "" : v)}
            options={[{ value: "all", label: "All content types" }, ...typeOptions.map((t) => ({ value: t.key, label: t.displayName }))]} />
        )}
        {locales.length > 1 && (
          <SimpleSelect ariaLabel="Locale" value={locale || "all"} onChange={(v) => set("qlocale", v === "all" ? "" : v)}
            options={[{ value: "all", label: "All locales" }, ...locales.map((l) => ({ value: l.code, label: l.name }))]} />
        )}
      </div>
      {page.error ? <LoadError what="the entries in review" error={page.error} />
        : !page.settled && rows.length === 0 ? <p className="text-neutral-600">Loading…</p>
        : rows.length === 0 ? (
          mine || stage
            ? <EmptyBox title="Nothing matches" text={mine ? "Nothing in review is assigned to you." : "No entry is in this stage."} />
            : <EmptyBox title="Nothing is in review" text="Entries appear here when they are saved in a content type with a review workflow." />
        ) : (
          <div className="overflow-x-auto rounded border border-neutral-150 bg-neutral-0">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-neutral-150 bg-neutral-100 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                  <th className="min-w-48 px-3 py-2">Entry</th>
                  <th className="hidden px-3 py-2 xl:table-cell">Content type</th>
                  <th className="hidden px-3 py-2 xl:table-cell">Locale</th>
                  <th className="hidden px-3 py-2 xl:table-cell">Status</th>
                  <th className="px-3 py-2">Review stage</th>
                  <th className="px-3 py-2">Assignee</th>
                  <th className="px-3 py-2">In stage since ▾</th>
                  <th className="hidden px-3 py-2 xl:table-cell">Last edited</th>
                  <th className="px-3 py-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const href = entryHref(r);
                  const rt = reviewTypes[r.type ?? ""];
                  return (
                    <tr key={r.id} className="cursor-pointer border-b border-neutral-150 last:border-0 hover:bg-neutral-100" onClick={() => navigate(href)}>
                      <td className={td}>
                        <Link to={href} onClick={(e) => e.stopPropagation()} className="hover:underline">{r.title || "Untitled"}</Link>
                        {/* Narrower than xl: the type, locale and status go under the title. */}
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-neutral-500 xl:hidden">{typeLabel(r)} <LocaleChip code={r.locale} /> <StatusBadge status={r.status} /></div>
                      </td>
                      <td className={`${td} hidden xl:table-cell`}>{typeLabel(r)}</td>
                      <td className={`${td} hidden xl:table-cell`}><Tip label={name(r.locale)}><span><LocaleChip code={r.locale} /></span></Tip></td>
                      <td className={`${td} hidden xl:table-cell`}><StatusBadge status={r.status} /></td>
                      <td className={td}><StageLabel name={r.review_stage_name} color={r.review_stage_color} /></td>
                      <td className={td}>{r.assignee_name ?? <span className="text-neutral-500">–</span>}</td>
                      <td className={td}>{inStageSince(r)}</td>
                      <td className={`${td} hidden xl:table-cell`}>{edited(r, person?.id ?? null, true)}</td>
                      <td className={`${td} whitespace-nowrap text-right`} onClick={(e) => e.stopPropagation()}>
                        <span className="flex flex-col items-end gap-2 xl:flex-row xl:justify-end">
                          {rt && r.type && r.document_id && (
                            <MoveToMenu entry={{ type: r.type, document_id: r.document_id, ...(r.locale ? { locale: r.locale } : {}) }} stages={stagesBy[rt.workflowId] ?? []} />
                          )}
                          <Link to={href} className="rounded border border-neutral-200 bg-neutral-0 px-3 py-1 text-sm font-semibold text-neutral-800 hover:border-neutral-500">Open</Link>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!page.lengthExact || page.length > PAGE ? (
              <p className="border-t border-neutral-150 px-3 py-2 text-sm text-neutral-600">The {PAGE} longest in their stage. Narrow by stage, content type or locale to see others.</p>
            ) : null}
          </div>
        )}
    </>
  );
});

const OwnCount = observer(({ where }: { where: Record<string, unknown> }) => {
  const db = useDb();
  return <>{useCount(db.entry_queue.where(where)).count ?? "…"}</>;
});

const StageChip = observer(({ s, on, where, onClick, cls }: {
  s: Stage; on: boolean; where: Record<string, unknown>; onClick: () => void; cls: (on: boolean) => string;
}) => {
  const db = useDb();
  const { count } = useCount(db.entry_queue.where(where));
  return (
    <button type="button" aria-pressed={on} className={cls(on)} onClick={onClick}>
      <StageDot color={s.color} /> {s.name} ({count ?? "…"})
    </button>
  );
});

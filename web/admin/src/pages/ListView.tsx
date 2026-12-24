import { Popover } from "@ark-ui/react/popover";
import { Portal } from "@ark-ui/react/portal";
import { observer, useCollection, useCount, useWindow } from "@vantage-ui/client/react";
import { ArrowDown, ArrowUp, EyeOff, FileX, PackageCheck, Plus, Search, Send, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { createPath, editPath, findType, type ContentType, type ListColumn } from "../contentTypes";
import { entityOf, useDb, type ContentRow } from "../db";
import { mayCreate, mayPublishIn, usePerson, useRecordActions, type RecordAction } from "../person";
import { AddToReleaseDialog, ReleaseListCellView, type CellItem } from "../components/releases";
import { releasePath, type ActionType } from "../releases";
import { listQuery, serializeFilters } from "../filters";
import { useLocales } from "../locales";
import { formatValue, fullDate, relativeDate } from "../format";
import { ColumnsMenu, LocaleChips, LocalePicker, PAGE_SIZES, PageSizeSelect, Pager, StatusBadge, Tip } from "../components/ui";
import { FiltersPopover } from "../components/FiltersPopover";
import { RowMenu } from "../components/RowMenu";
import { DeleteDialog, deletedText, type DeleteRequest } from "../components/DeleteDialog";
import { BulkPublishDialog, BulkUnpublishDialog } from "../components/BulkPublish";
import { showToast } from "../components/Toaster";
import { StageLabel, useReviewFilterInfo } from "../review";

type Col = ListColumn & { sortable: boolean; kind: "title" | "plain" | "count" | "locales" | "status" | "updated" | "stage" | "assignee" | "releases" };

function listColumns(t: ContentType, review: boolean): Col[] {
  const cols: Col[] = [
    { name: t.titleColumn, label: t.fields.find((f) => f.name === t.titleColumn)?.label ?? t.titleColumn, sortable: true, kind: "title" },
    ...t.columns.map((c) => ({ ...c, sortable: c.sortable ?? true, kind: c.count ? "count" as const : "plain" as const })),
  ];
  const locales: Col = { name: "locales", label: "Available in", sortable: false, kind: "locales" };
  if (t.localized && !review) cols.push(locales);
  if (t.draftAndPublish) cols.push({ name: "status", label: "Status", sortable: true, kind: "status" });
  // Chunk 14: the planned releases each entry is in (one entry_releases read for the page).
  if (t.draftAndPublish) cols.push({ name: "releases", label: "To be released in", sortable: false, kind: "releases" });
  // Chunk 12: types in a review workflow show the stage (sorted by its place in the workflow,
  // ours) and the assignee right after Status, then Available in (lists-home-queue.md,
  // mockups/list-review-columns.html, approved).
  if (review) {
    cols.push({ name: "review_stage_position", label: "Review stage", sortable: true, kind: "stage" });
    cols.push({ name: "assignee_name", label: "Assignee", sortable: true, kind: "assignee" });
    if (t.localized) cols.push(locales);
  }
  cols.push({ name: "updated_at", label: "Updated", sortable: true, kind: "updated" });
  return cols;
}

const hiddenKey = (t: ContentType) => `contrapi.hidden.${t.key}`;

// Column widths in rem. The title column has no fixed width: it takes what is left, never
// less than TITLE_MIN_REM (the table scrolls sideways before it shrinks further).
const CHECK_REM = 2.75;
const ACTIONS_REM = 3;
const TITLE_MIN_REM = 16;

function colRem(c: Col): number {
  if (c.kind === "status") return 7.5;
  if (c.kind === "locales") return 7.5;
  if (c.kind === "stage") return 10.5;
  if (c.kind === "assignee") return 9.5;
  if (c.kind === "releases") return 9.5;
  if (c.kind === "count") return 9.5;
  if (c.kind === "updated" || c.format === "relative") return 8.5;
  if (c.format === "money") return 6.5;
  if (c.format === "bool") return 5.5;
  return 14; // other text columns
}

const tableMinRem = (cols: Col[]) =>
  CHECK_REM + ACTIONS_REM + cols.reduce((sum, c) => sum + (c.kind === "title" ? TITLE_MIN_REM : colRem(c)), 0);

/** The full value on hover, for text a narrow cell cuts off. */
function cellTitle(c: Col, row: ContentRow): string | undefined {
  if (c.kind === "stage") return String(row.review_stage_name ?? "") || undefined;
  if (c.kind === "locales" || c.kind === "status" || c.kind === "updated" || c.kind === "releases" || c.kind === "count" || c.format === "relative") return undefined;
  const v = row[c.name];
  return v === null || v === undefined || v === "" ? undefined : formatValue(v, c.format);
}

export function ListView() {
  const { type } = useParams();
  const t = findType(type);
  if (!t) return <Navigate to="/content-manager" replace />;
  if (t.kind === "single") return <Navigate to={`/content-manager/single-types/${t.key}`} replace />;
  return <ListScreen key={t.key} t={t} />;
}

const ListScreen = observer(({ t }: { t: ContentType }) => {
  const db = useDb();
  const person = usePerson();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const review = useReviewFilterInfo(t.key);
  const { locale, sortCol, sortDir, q, fields, filters, where, assignedToMe } =
    listQuery(t, params, useLocales().defaultCode, { review, me: person?.id ?? null });
  const page = Math.max(1, Number(params.get("page") ?? 1) || 1);
  const pageSizeParam = Number(params.get("pageSize") ?? 10);
  const pageSize = PAGE_SIZES.includes(pageSizeParam) ? pageSizeParam : 10;

  // Search box: typed text goes to the URL after a short pause.
  const [qInput, setQInput] = useState(q);
  useEffect(() => setQInput(q), [q]);
  useEffect(() => {
    if (qInput === q) return;
    const h = setTimeout(() => update({ q: qInput || null, page: null }), 250);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qInput]);

  const [hidden, setHidden] = useState<string[]>(() => JSON.parse(localStorage.getItem(hiddenKey(t)) ?? "[]"));
  useEffect(() => localStorage.setItem(hiddenKey(t), JSON.stringify(hidden)), [hidden, t]);

  const [duplicating, setDuplicating] = useState(false);
  // Ticked entries, by document id; ticks on rows that leave the list are dropped below.
  const [selected, setSelected] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<DeleteRequest | null>(null);
  const [bulk, setBulk] = useState<"publish" | "unpublish" | "release" | null>(null);

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: false });
  }

  // The server filters, sorts and pages: one where + sort + window.
  const collection = entityOf(db, t.entity).where(where).sort(sortCol, sortDir);
  const win = useWindow<ContentRow>(collection, (page - 1) * pageSize, pageSize);
  const { count } = useCount(collection);
  const total = count ?? (win.lengthExact ? win.length : null);

  const allCols = listColumns(t, review !== null);
  const toggleable = allCols.filter((c) => c.kind !== "title");
  const cols = allCols.filter((c) => !hidden.includes(c.name));

  const rows = win.items;
  const loading = !win.settled && rows.every((r) => r === undefined);
  const pageDocs = rows.flatMap((r) => (r ? [String(r.document_id)] : []));
  const ticked = selected.filter((d) => pageDocs.includes(d));
  const allTicked = pageDocs.length > 0 && pageDocs.every((d) => ticked.includes(d));
  // Bulk Publish / Unpublish (chunk 06, bulk.md): on draft & publish types, for roles that may publish.
  const tickedRows = rows.filter((r): r is ContentRow => Boolean(r) && ticked.includes(String(r!.document_id)));
  // Chunk 09: what this person may do with each visible row comes from the server
  // (record_actions); hidden when no role of theirs may, as Strapi hides them.
  const rowActions = useRecordActions(t.key, rows.flatMap((r) => (r ? [String(r.id)] : [])));
  const allow = (r: ContentRow, a: RecordAction) => Boolean(rowActions?.[String(r.id)]?.includes(a));
  const bulkPublish = t.draftAndPublish && tickedRows.length > 0 && tickedRows.every((r) => allow(r, "publish_entries"));
  const canBulkPublish = bulkPublish && tickedRows.some((r) => r.status !== "published");
  const canBulkUnpublish = bulkPublish && tickedRows.some((r) => r.status === "published" || r.status === "modified");
  const canBulkDelete = tickedRows.length > 0 && tickedRows.every((r) => allow(r, "delete_entries"));
  // Chunk 14: Add to release, for people who may publish this language.
  const canAddToRelease = t.draftAndPublish && tickedRows.length > 0 && mayPublishIn(person, t.localized ? locale : null);
  const showReleases = t.draftAndPublish && cols.some((c) => c.kind === "releases");
  const releasesOf = useReleasesByDocument(showReleases ? t.key : null, t.localized ? locale : null, pageDocs);
  const canCreate = mayCreate(person);
  const toggle = (doc: string) => setSelected((s) => (s.includes(doc) ? s.filter((x) => x !== doc) : [...s, doc]));

  // A new page, locale, search or filter starts with nothing ticked.
  const viewKey = `${locale}|${q}|${params.get("filters")}|${params.get("assigned")}|${page}|${pageSize}`;
  useEffect(() => setSelected([]), [viewKey]);

  const filtered = Boolean(q) || filters.length > 0 || assignedToMe;

  // Duplicate (Q5): one click makes the copy and opens it.
  async function duplicate(row: ContentRow) {
    const documentId = String(row.document_id);
    if (duplicating) return;
    setDuplicating(true);
    const outcome = await db.run.clone_entry.start({ type: t.key, document_id: documentId, ...(t.localized ? { locale } : {}) }).done;
    setDuplicating(false);
    if (!outcome.ok) { showToast(outcome.error.message, "error"); return; }
    const r = outcome.value as { document_id: string; renamed?: Record<string, string> };
    showToast("Duplicated");
    navigate(editPath(t, r.document_id, locale, params.toString()), { state: { renamed: r.renamed ?? {}, from: Object.fromEntries(Object.keys(r.renamed ?? {}).map((k) => [k, String(row[k] ?? "")])) } });
  }

  return (
    <div className="px-10 py-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[2rem] font-semibold leading-tight text-neutral-800">{t.displayName}</h1>
          <p className="mt-1 text-neutral-600">
            {total === null ? "…" : `${total} ${total === 1 ? "entry" : "entries"} found`}
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => navigate(createPath(t, locale, params.toString()))}
            className="flex items-center gap-2 rounded bg-primary-600 px-4 py-2 font-semibold text-white hover:bg-primary-700"
          >
            <Plus size={16} /> Create new entry
          </button>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {ticked.length > 0 ? (
          <>
            <span className="font-semibold text-neutral-800">
              {ticked.length} {ticked.length === 1 ? "entry" : "entries"} selected
            </span>
            {canBulkPublish && (
              <button
                type="button"
                onClick={() => setBulk("publish")}
                className="flex items-center gap-2 rounded bg-primary-600 px-3 py-1.5 font-semibold text-white hover:bg-primary-700"
              >
                <Send size={14} /> Publish
              </button>
            )}
            {canBulkUnpublish && (
              <button
                type="button"
                onClick={() => setBulk("unpublish")}
                className="flex items-center gap-2 rounded border border-neutral-200 bg-neutral-0 px-3 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500"
              >
                <EyeOff size={14} /> Unpublish
              </button>
            )}
            {canAddToRelease && (
              <button
                type="button"
                onClick={() => setBulk("release")}
                className="flex items-center gap-2 rounded border border-neutral-200 bg-neutral-0 px-3 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500"
              >
                <PackageCheck size={14} /> Add to release
              </button>
            )}
            {canBulkDelete && (
              <button
                type="button"
                onClick={() => setDeleting({ documentIds: ticked, allLocales: false })}
                className="flex items-center gap-2 rounded border border-red-200 bg-red-50 px-3 py-1.5 font-semibold text-red-700 hover:border-red-400"
              >
                <Trash2 size={14} /> Delete
              </button>
            )}
          </>
        ) : (
          <>
            <label className="flex w-72 items-center gap-2 rounded border border-neutral-200 bg-neutral-0 px-3 py-1.5 text-neutral-500 focus-within:border-primary-600">
              <Search size={14} />
              <input
                value={qInput}
                onChange={(e) => setQInput(e.target.value)}
                placeholder={`Search ${t.displayName.toLowerCase()}`}
                aria-label="Search entries"
                className="w-full bg-transparent text-neutral-800 outline-none"
              />
              {qInput && (
                <button type="button" aria-label="Clear search" onClick={() => setQInput("")} className="text-neutral-500 hover:text-neutral-800">
                  <X size={14} />
                </button>
              )}
            </label>
            <FiltersPopover
              fields={fields}
              filters={filters}
              onChange={(f) => update({ filters: serializeFilters(f), page: null })}
              me={person?.id ? { id: person.id, name: person.name } : null}
            />
            {/* Chunk 12 (ours): the most common filter in one click, on types with a workflow. */}
            {review && (
              <button type="button" aria-pressed={assignedToMe} onClick={() => update({ assigned: assignedToMe ? null : "me", page: null })}
                className={`flex items-center gap-1 rounded-full border px-3 py-1 text-sm ${assignedToMe ? "border-neutral-500 bg-neutral-150 font-semibold text-neutral-800" : "border-neutral-200 bg-neutral-0 text-neutral-800 hover:border-neutral-500"}`}>
                Assigned to me {assignedToMe && <X size={12} aria-hidden />}
              </button>
            )}
          </>
        )}
        <div className="flex-1" />
        {t.localized && <LocalePicker value={locale} onChange={(v) => update({ locale: v, page: null })} />}
        <ColumnsMenu
          columns={toggleable}
          hidden={hidden}
          onToggle={(n) => setHidden((h) => (h.includes(n) ? h.filter((x) => x !== n) : [...h, n]))}
          onReset={() => setHidden([])}
        />
      </div>

      {win.error && (
        <p role="alert" className="mt-4 rounded border border-red-200 bg-red-50 px-4 py-2 text-red-700">{win.error}</p>
      )}

      {/* Fixed column widths (rem); the title takes the rest, at least TITLE_MIN. When the
          columns don't fit, the card scrolls sideways instead of squeezing them. */}
      <div className="mt-4 overflow-x-auto rounded-md bg-neutral-0 shadow-sm">
        <table
          className="table-fixed border-collapse"
          style={{ width: `max(100%, ${tableMinRem(cols)}rem)` }}
        >
          <colgroup>
            <col style={{ width: `${CHECK_REM}rem` }} />
            {cols.map((c) => (
              <col key={c.name} style={c.kind === "title" ? undefined : { width: `${colRem(c)}rem` }} />
            ))}
            <col style={{ width: `${ACTIONS_REM}rem` }} />
          </colgroup>
          <thead>
            <tr className="border-b border-neutral-150">
              <th className="h-10 pl-4">
                <input
                  type="checkbox"
                  aria-label="Select all entries"
                  checked={allTicked}
                  disabled={pageDocs.length === 0}
                  onChange={() => setSelected(allTicked ? [] : pageDocs)}
                  className="h-4 w-4 accent-primary-600"
                />
              </th>
              {cols.map((c) => (
                <th
                  key={c.name}
                  title={c.label}
                  className="h-10 overflow-hidden px-4 text-left text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap text-neutral-600"
                >
                  {c.sortable ? (
                    <button
                      type="button"
                      onClick={() => update({ sort: `${c.name}:${sortCol === c.name && sortDir === "asc" ? "desc" : "asc"}`, page: null })}
                      className="flex max-w-full items-center gap-1 uppercase hover:text-neutral-800"
                    >
                      <span className="truncate">{c.label}</span>
                      {sortCol === c.name && (sortDir === "asc" ? <ArrowUp size={12} className="shrink-0" /> : <ArrowDown size={12} className="shrink-0" />)}
                    </button>
                  ) : (
                    <span className="block truncate">{c.label}</span>
                  )}
                </th>
              ))}
              <th aria-label="Row actions" />
            </tr>
          </thead>
          <tbody>
            {loading &&
              Array.from({ length: 3 }, (_, i) => (
                <tr key={i} className="border-b border-neutral-150">
                  <td colSpan={cols.length + 2} className="h-10 px-4">
                    <div className="h-3 w-1/3 animate-pulse rounded bg-neutral-150" />
                  </td>
                </tr>
              ))}
            {!loading && rows.map((row, i) =>
              row ? (
                <tr
                  key={row.id}
                  onClick={() => navigate(editPath(t, String(row.document_id), locale, params.toString(), (page - 1) * pageSize + i))}
                  className="h-10 cursor-pointer border-b border-neutral-150 last:border-b-0 hover:bg-neutral-100"
                >
                  <td className="pl-4" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${String(row[t.titleColumn] ?? "entry")}`}
                      checked={ticked.includes(String(row.document_id))}
                      onChange={() => toggle(String(row.document_id))}
                      className="h-4 w-4 accent-primary-600"
                    />
                  </td>
                  {cols.map((c) => (
                    <td key={c.name} className="overflow-hidden px-4 text-neutral-800">
                      <div className="truncate" title={cellTitle(c, row)}>
                        {c.kind === "releases"
                          ? <ReleaseListCellView items={releasesOf[String(row.document_id)] ?? []} onOpen={(id) => navigate(releasePath(id))} />
                          : <Cell col={c} row={row} />}
                      </div>
                    </td>
                  ))}
                  <td className="pr-2">
                    <RowMenu
                      t={t}
                      locale={locale}
                      editHref={editPath(t, String(row.document_id), locale, params.toString(), (page - 1) * pageSize + i)}
                      onEdit={() => navigate(editPath(t, String(row.document_id), locale, params.toString(), (page - 1) * pageSize + i))}
                      onDuplicate={allow(row, "clone_entry") ? () => duplicate(row) : undefined}
                      onDelete={!allow(row, "delete_entries") ? undefined : (allLocales) =>
                        setDeleting({ documentIds: [String(row.document_id)], allLocales, title: String(row[t.titleColumn] ?? "") || undefined })
                      }
                    />
                  </td>
                </tr>
              ) : (
                <tr key={`p${i}`} className="h-10 border-b border-neutral-150">
                  <td colSpan={cols.length + 2} className="px-4 text-neutral-500">…</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
        {win.settled && !win.error && rows.length === 0 && (
          <div className="flex flex-col items-center gap-3 py-14 text-neutral-600">
            <FileX size={48} className="text-primary-200" />
            {assignedToMe && !q && filters.length === 0 ? (
              <>
                <p className="font-semibold text-neutral-800">No {t.displayName.toLowerCase()} are assigned to you</p>
                <p>Clear the filter to see every {t.displayName.toLowerCase().replace(/s$/, "")}.</p>
                <button type="button" onClick={() => update({ assigned: null, page: null })} className="text-primary-600 hover:underline">Clear the filter</button>
              </>
            ) : filtered ? (
              <>
                <p className="font-semibold text-neutral-800">No entries match</p>
                <button
                  type="button"
                  onClick={() => { setQInput(""); update({ q: null, filters: null, assigned: null, page: null }); }}
                  className="text-primary-600 hover:underline"
                >
                  Clear filters
                </button>
              </>
            ) : (
              <>
                <p className="font-semibold text-neutral-800">No content found</p>
                {canCreate && <button
                  type="button"
                  onClick={() => navigate(createPath(t, locale, params.toString()))}
                  className="flex items-center gap-2 rounded border border-primary-200 bg-primary-100 px-4 py-2 font-semibold text-primary-600 hover:border-primary-500"
                >
                  <Plus size={16} /> Create new entry
                </button>}
              </>
            )}
          </div>
        )}
      </div>

      {total !== null && total > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center gap-2 text-neutral-600">
            <PageSizeSelect value={pageSize} onChange={(n) => update({ pageSize: String(n), page: null })} />
            <span>Entries per page</span>
          </div>
          {total > pageSize && (
            <Pager total={total} pageSize={pageSize} page={page} onPage={(p) => update({ page: String(p) })} />
          )}
        </div>
      )}

      {bulk === "publish" && (
        <BulkPublishDialog
          t={t}
          locale={locale}
          rows={tickedRows}
          onClose={() => setBulk(null)}
          onPublished={(docs) => {
            setBulk(null);
            // The entries that weren't published stay ticked.
            setSelected((s) => s.filter((d) => !docs.includes(d)));
            showToast(`Published ${docs.length} ${docs.length === 1 ? "entry" : "entries"}`);
          }}
        />
      )}
      {bulk === "unpublish" && (
        <BulkUnpublishDialog
          t={t}
          locale={locale}
          documentIds={tickedRows.filter((r) => r.status !== "draft").map((r) => String(r.document_id))}
          onClose={() => setBulk(null)}
          onUnpublished={(n) => {
            setBulk(null);
            showToast(`Unpublished ${n} ${n === 1 ? "entry" : "entries"}`);
          }}
        />
      )}
      {bulk === "release" && (
        <AddToReleaseDialog type={t.key} locale={t.localized ? locale : null} documentIds={tickedRows.map((r) => String(r.document_id))}
          onClose={() => setBulk(null)} onAdded={() => setSelected([])} />
      )}
      {deleting && (
        <DeleteDialog
          t={t}
          locale={locale}
          request={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(n, unlinked) => {
            setDeleting(null);
            setSelected((s) => s.filter((d) => !deleting.documentIds.includes(d)));
            showToast(deletedText(`${n} ${n === 1 ? "entry" : "entries"} deleted`, unlinked));
          }}
        />
      )}
    </div>
  );
});

const Cell = observer(({ col, row }: { col: Col; row: ContentRow }) => {
  const v = row[col.name];
  switch (col.kind) {
    case "title":
      return <span className="font-semibold text-neutral-800">{formatValue(v)}</span>;
    case "count":
      return <RelationCount col={col} row={row} />;
    case "locales":
      return <LocaleChips locales={v} />;
    case "status":
      return <StatusBadge status={v} />;
    case "stage":
      return <StageLabel name={row.review_stage_name as string | null} color={row.review_stage_color as string | null} />;
    case "assignee":
      return <>{(v as string | null) || <span className="text-neutral-500">–</span>}</>;
    case "updated":
      return (
        <Tip label={fullDate(v as string)}>
          <span>{relativeDate(v as string)}</span>
        </Tip>
      );
    default:
      if (col.format === "relative")
        return (
          <Tip label={fullDate(v as string)}>
            <span>{relativeDate(v as string)}</span>
          </Tip>
        );
      return <>{formatValue(v, col.format)}</>;
  }
});

/**
 * Chunk 03 (relation-field.md "Lists"): "3 categories", a button whose popover lists the related
 * entries' names, each opening its entry. The count comes with the row (a rollup); the names are
 * read only once the popover opens, so the list itself stays one query.
 */
function RelationCount({ col, row }: { col: Col; row: ContentRow }) {
  const [open, setOpen] = useState(false);
  const c = col.count!;
  const n = Number(row[col.name] ?? 0);
  if (!n) return <span className="text-neutral-500">-</span>;
  return (
    // The row opens the entry on click; nothing in here should (the popover is portaled, but
    // React still bubbles its clicks through this span).
    <span onClick={(e) => e.stopPropagation()}>
      <Popover.Root open={open} onOpenChange={(d) => setOpen(d.open)} positioning={{ placement: "bottom-start" }}>
        <Popover.Trigger className="rounded px-1 -mx-1 text-neutral-800 underline decoration-neutral-300 underline-offset-2 hover:bg-neutral-150 hover:decoration-neutral-600">
          {n} {n === 1 ? c.one : c.many}
        </Popover.Trigger>
        <Portal>
          <Popover.Positioner>
            <Popover.Content aria-label={col.label} className="z-50 max-h-72 w-64 overflow-y-auto rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
              {open && <RelatedNames col={col} row={row} />}
            </Popover.Content>
          </Popover.Positioner>
        </Portal>
      </Popover.Root>
    </span>
  );
}

const RelatedNames = observer(({ col, row }: { col: Col; row: ContentRow }) => {
  const navigate = useNavigate();
  const c = col.count!;
  const target = findType(c.target);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const many = (row as any)[c.relation];
  const { items, loadState, error } = useCollection<ContentRow>(many.sort(c.sort, "asc"));
  if (error) return <p role="alert" className="px-3 py-2 text-sm text-red-600">{error}</p>;
  if (items.length === 0) {
    return <p className="px-3 py-2 text-sm text-neutral-600">{loadState === "complete" ? "No relations" : "Relations are loading"}</p>;
  }
  return (
    <ul>
      {items.map((r) => {
        const title = String(r[c.title] ?? "") || "Untitled";
        const doc = String(r[c.document] ?? "");
        return (
          <li key={String(r.id)}>
            <button type="button" disabled={!target || !doc}
              onClick={() => target && navigate(editPath(target, doc, String(row.locale ?? "")))}
              className="block w-full truncate px-3 py-1.5 text-left text-sm text-neutral-800 hover:bg-primary-100" title={title}>
              {title}
            </button>
          </li>
        );
      })}
    </ul>
  );
});

/** The planned releases of the entries on the page, by document id (entry_releases, live). */
function useReleasesByDocument(type: string | null, locale: string | null, docs: string[]): Record<string, CellItem[]> {
  const db = useDb();
  const { items } = useCollection(db.entry_releases.where({
    // No `in ()` while the page has no rows yet: an id no entry has.
    entry_type: type ?? "-", document_id: type && docs.length > 0 ? docs : "-", ...(locale ? { locale } : {}),
  }).sort("release_name", "asc"));
  const out: Record<string, CellItem[]> = {};
  for (const r of items) {
    if (!r.document_id) continue;
    (out[r.document_id] ??= []).push({ release_id: String(r.release_id), release_name: r.release_name ?? "Untitled", type: (r.type ?? "publish") as ActionType });
  }
  return out;
}

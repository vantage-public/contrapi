import { Plus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { observer, useCount, useWindow } from "@vantage-ui/client/react";
import { useDb } from "../db";
import { mayPublish, usePerson } from "../person";
import {
  MODE_LABEL, entriesText, releaseDate, releasePath, useReadiness,
  type ChipKind, type ReadinessRow, type ReleaseMode,
} from "../releases";
import { PAGE_SIZES, PageSizeSelect, Pager, SimpleSelect } from "../components/ui";
import { ReleaseChip, ReleaseFormDialog } from "../components/releases";
import { NoPermissions } from "../components/NoPermissions";
import type { ReleasesFields } from "../vantage.gen";

/*
 * Releases (chunk 14): two tabs, Planned and Done (Q14), each sorted, filtered and paged by the
 * server. Planned rows carry their readiness (Empty / Ready / Blocked, "x of y ready"), worked out
 * for the page on screen by release_readiness; Done rows their stored outcome. "New Release" for
 * people who may publish in some language. Live: a release that runs moves to Done at once.
 * Spec: agents/chunks/14-releases/notes/screens.md §1, mockups/releases-list.approved.png
 */

type Row = ReleasesFields;
type Tab = "planned" | "done";
type Frozen = "done" | "partial" | "failed";
const DONE_STATES: Frozen[] = ["done", "partial", "failed"];

const PLANNED_SORTS = [
  { value: "-updated_at", label: "Most recent updates" },
  { value: "updated_at", label: "Oldest updates" },
  { value: "-created_at", label: "Most recently created" },
  { value: "name", label: "Name (A to Z)" },
  { value: "-name", label: "Name (Z to A)" },
];
const DONE_SORTS = [
  { value: "-released_at", label: "Released (latest first)" },
  { value: "released_at", label: "Released (oldest first)" },
  { value: "name", label: "Name (A to Z)" },
  { value: "-name", label: "Name (Z to A)" },
];

export function ReleasesPage() {
  const person = usePerson();
  // Authors see their own entries' releases in the edit view only (Q1).
  if (person && !mayPublish(person)) {
    return <main className="min-w-0 flex-1 overflow-auto"><NoPermissions kind="notFound" message="Releases are for people who publish entries." /></main>;
  }
  return <ReleasesScreen />;
}

const ReleasesScreen = observer(() => {
  const db = useDb();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "done" ? "done" : "planned";
  const sorts = tab === "done" ? DONE_SORTS : PLANNED_SORTS;
  const sort = sorts.some((s) => s.value === params.get("sort")) ? params.get("sort")! : sorts[0]!.value;
  const mode = params.get("mode") ?? "";
  const status = params.get("status") ?? "";
  const page = Math.max(1, Number(params.get("page") ?? 1) || 1);
  const sizeParam = Number(params.get("pageSize") ?? 10);
  const pageSize = PAGE_SIZES.includes(sizeParam) ? sizeParam : 10;
  const [creating, setCreating] = useState(false);

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    setParams(next);
  }

  // The same descriptions as the tab counts below, so an unfiltered tab's count is asked once.
  const state = tab === "planned" ? ("planned" as const) : status ? (status as Frozen) : DONE_STATES;
  const where = { state, ...(mode ? { release_mode: mode } : {}) };
  const desc = sort.startsWith("-");
  const collection = db.releases.where(where).sort(sort.replace(/^-/, "") as "name", desc ? "desc" : "asc");
  const win = useWindow(collection, (page - 1) * pageSize, pageSize);
  const planned = useCount(db.releases.where({ state: "planned" })).count;
  const done = useCount(db.releases.where({ state: DONE_STATES })).count;
  const rows = win.items.filter((r): r is NonNullable<typeof r> => Boolean(r));
  // The pager's total is the window's own (the server sends it with the rows): no count of its own.
  const total = win.lengthExact || win.length > 0 ? win.length : null;

  // Readiness of the planned releases on this page, asked again when any of them changes.
  const plannedIds = tab === "planned" ? rows.map((r) => r.id) : [];
  const watch = rows.map((r) => `${r.id}:${r.entry_count ?? 0}:${r.updated_at ?? ""}`).join(",");
  const readiness = useReadiness(plannedIds, watch);

  return (
    <main className="min-w-0 flex-1 overflow-auto px-10 py-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[2rem] font-semibold leading-tight text-neutral-800">Releases</h1>
          <p className="mt-1 text-neutral-600">{planned === null || done === null ? "…" : `${planned + done} ${planned + done === 1 ? "release" : "releases"}`}</p>
        </div>
        <button type="button" onClick={() => setCreating(true)}
          className="flex items-center gap-2 rounded bg-primary-600 px-4 py-2 font-semibold text-white hover:bg-primary-700">
          <Plus size={16} /> New Release
        </button>
      </div>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-3 border-b border-neutral-150">
        <div role="tablist" aria-label="Releases" className="flex gap-1">
          {(["planned", "done"] as const).map((t) => (
            <button key={t} role="tab" type="button" aria-selected={tab === t}
              onClick={() => update({ tab: t === "planned" ? null : t, page: null, sort: null, status: null })}
              className={`-mb-px border-b-2 px-4 py-2 ${tab === t ? "border-primary-600 font-semibold text-neutral-800" : "border-transparent text-neutral-600 hover:text-neutral-800"}`}>
              {t === "planned" ? "Planned" : "Done"} ({t === "planned" ? planned ?? "…" : done ?? "…"})
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 pb-2">
          {tab === "done" && (
            <SimpleSelect ariaLabel="Status" value={status || "any"} onChange={(v) => update({ status: v === "any" ? null : v, page: null })}
              options={[{ value: "any", label: "Status: Any" }, { value: "done", label: "Status: Done" }, { value: "partial", label: "Status: Partial" }, { value: "failed", label: "Status: Failed" }]} />
          )}
          <SimpleSelect ariaLabel="Release mode" value={mode || "any"} onChange={(v) => update({ mode: v === "any" ? null : v, page: null })}
            options={[{ value: "any", label: "Release mode: Any" }, { value: "all_or_nothing", label: "Release mode: All required" }, { value: "allow_partial", label: "Release mode: Allow partial" }]} />
          <SimpleSelect ariaLabel="Sort" value={sort} onChange={(v) => update({ sort: v, page: null })}
            options={sorts.map((s) => ({ value: s.value, label: `Sort: ${s.label}` }))} />
        </div>
      </div>

      {win.error && <p role="alert" className="mt-4 rounded border border-red-200 bg-red-50 px-4 py-2 text-red-700">{win.error}</p>}

      <ReleasesTable tab={tab} rows={rows} loading={!win.settled && rows.length === 0} readiness={readiness}
        onOpen={(id) => navigate(releasePath(id))} />

      {win.settled && !win.error && rows.length === 0 && (
        <div className="mt-4 flex flex-col items-center gap-2 rounded-md border border-dashed border-neutral-200 py-14 text-neutral-600">
          <p className="font-semibold text-neutral-800">No releases</p>
          {(mode || status) && <button type="button" onClick={() => update({ mode: null, status: null, page: null })} className="text-primary-600 hover:underline">Clear filters</button>}
        </div>
      )}

      {total !== null && total > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center gap-2 text-neutral-600">
            <PageSizeSelect value={pageSize} onChange={(n) => update({ pageSize: String(n), page: null })} />
            <span>Releases per page</span>
          </div>
          {total > pageSize && <Pager total={total} pageSize={pageSize} page={page} onPage={(p) => update({ page: String(p) })} />}
        </div>
      )}

      {creating && <ReleaseFormDialog onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); navigate(releasePath(id)); }} />}
    </main>
  );
});

/** The table of one tab (also the gallery's). */
export function ReleasesTable({ tab, rows, loading, readiness, onOpen }: {
  tab: Tab;
  rows: Pick<Row, "id" | "name" | "state" | "release_mode" | "released_at" | "published_count" | "unpublished_count" | "skipped_count" | "entry_count">[];
  loading: boolean; readiness: Record<string, ReadinessRow> | null; onOpen: (id: string) => void;
}) {
  const th = "h-10 px-4 text-left text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap text-neutral-600";
  const chip = (r: (typeof rows)[number]): ChipKind | null =>
    r.state === "planned" ? (readiness?.[r.id]?.readiness ?? null) : (r.state as ChipKind | null);
  return (
    <div className="mt-4 overflow-x-auto rounded-md bg-neutral-0 shadow-sm">
      <table className="w-full min-w-[44rem] table-fixed border-collapse">
        <colgroup>
          <col />
          <col style={{ width: "8rem" }} />
          {tab === "done" && <col style={{ width: "14rem" }} />}
          <col style={{ width: "13rem" }} />
          <col style={{ width: "10rem" }} />
        </colgroup>
        <thead>
          <tr className="border-b border-neutral-150">
            <th className={th}>Name</th>
            <th className={th}>Status</th>
            {tab === "done" && <th className={th}>Released</th>}
            <th className={th}>Entries</th>
            <th className={th}>Release mode</th>
          </tr>
        </thead>
        <tbody>
          {loading && Array.from({ length: 3 }, (_, i) => (
            <tr key={i} className="border-b border-neutral-150"><td colSpan={5} className="h-10 px-4"><div className="h-3 w-1/3 animate-pulse rounded bg-neutral-150" /></td></tr>
          ))}
          {rows.map((r) => (
            <tr key={r.id} onClick={() => onOpen(r.id)} className="h-11 cursor-pointer border-b border-neutral-150 last:border-b-0 hover:bg-neutral-100">
              <td className="truncate px-4 font-semibold text-neutral-800">
                <Link to={releasePath(r.id)} onClick={(e) => e.stopPropagation()} className="hover:underline">{r.name}</Link>
              </td>
              <td className="px-4"><ReleaseChip kind={chip(r)} /></td>
              {tab === "done" && <td className="truncate px-4 text-neutral-800">{releaseDate(r.released_at)}</td>}
              <td className="truncate px-4 text-neutral-800">{entriesText(r, r.state === "planned" ? readiness?.[r.id] ?? null : null)}</td>
              <td className="truncate px-4 text-neutral-800">{r.release_mode ? MODE_LABEL[r.release_mode as ReleaseMode] : "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

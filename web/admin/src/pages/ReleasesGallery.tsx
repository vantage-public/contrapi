import { useState, type ReactNode } from "react";
import {
  ActionToggle, AddToReleaseView, EntryStatus, ReleaseChip, ReleaseFormView, ReleaseListCellView, ReleasesPanelView,
  type ReleaseDraft,
} from "../components/releases";
import { ReleasesTable } from "./ReleasesPage";
import { EntriesGroup } from "./ReleaseDetail";
import type { ActionType, EntryCheck } from "../releases";

/*
 * Chunk 14's pieces with sample data, every state (/gallery): chips, the Planned and Done tables,
 * a release's entry tables (planned with a blocking entry and a deleted one; frozen with every
 * outcome), the release form (new, errors, edit), Add to release (one entry, several, none to
 * pick), the edit view's Releases box and the list cell. Nothing here reads or writes the server.
 * Spec: agents/chunks/14-releases/mockups/*.approved.png
 */

const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();
const none = () => undefined;

const PLANNED = [
  { id: "1", name: "Spring launch", state: "planned" as const, release_mode: "all_or_nothing" as const, released_at: null, published_count: null, unpublished_count: null, skipped_count: null, entry_count: 2 },
  { id: "2", name: "Launch day", state: "planned" as const, release_mode: "all_or_nothing" as const, released_at: null, published_count: null, unpublished_count: null, skipped_count: null, entry_count: 2 },
  { id: "3", name: "Weekly plans with a very long name that has to be cut somewhere in the table", state: "planned" as const, release_mode: "allow_partial" as const, released_at: null, published_count: null, unpublished_count: null, skipped_count: null, entry_count: 1 },
  { id: "4", name: "Nothing yet", state: "planned" as const, release_mode: "all_or_nothing" as const, released_at: null, published_count: null, unpublished_count: null, skipped_count: null, entry_count: 0 },
];
const READINESS = {
  "1": { id: "1", total: 2, ready: 2, readiness: "ready" as const },
  "2": { id: "2", total: 2, ready: 1, readiness: "blocked" as const },
  "3": { id: "3", total: 1, ready: 1, readiness: "ready" as const },
  "4": { id: "4", total: 0, ready: 0, readiness: "empty" as const },
};
const DONE = [
  { id: "7", name: "Weekly plans", state: "done" as const, release_mode: "all_or_nothing" as const, released_at: ago(60), published_count: 1, unpublished_count: 0, skipped_count: 0, entry_count: 1 },
  { id: "6", name: "Partners", state: "partial" as const, release_mode: "allow_partial" as const, released_at: ago(60 * 24 * 26), published_count: 3, unpublished_count: 0, skipped_count: 1, entry_count: 4 },
  { id: "5", name: "January", state: "failed" as const, release_mode: "all_or_nothing" as const, released_at: ago(60 * 24 * 33), published_count: 0, unpublished_count: 0, skipped_count: 2, entry_count: 2 },
];

const e = (over: Partial<EntryCheck>): EntryCheck => ({
  action_id: "1", type: "publish", entry_type: "article", document_id: "doc", locale: "en", title: "Orbit", status: "published",
  ready: true, problem: null, gone: false, outcome: null, reason: null, ...over,
});
const PLANNED_ROWS: EntryCheck[] = [
  e({ action_id: "1", title: "Orbit", status: "published", type: "unpublish" }),
  e({ action_id: "2", title: "Launch", status: "draft", ready: false, problem: "Description is required" }),
  e({ action_id: "3", entry_type: "plan", title: "Starter", status: "modified" }),
  e({ action_id: "4", title: "Gone", gone: true, ready: false, problem: "This entry no longer exists", status: null }),
  e({ action_id: "5", entry_type: "article", title: "Rocket fuel", status: "draft", ready: false, problem: 'Not in "Reviewed" yet', locale: "fr" }),
];
const FROZEN_ROWS: EntryCheck[] = [
  e({ action_id: "6", title: "Lancement", locale: "fr", outcome: "skipped_invalid", reason: "Description is required", ready: false }),
  e({ action_id: "7", entry_type: "plan", title: "Starter", outcome: "skipped_held", ready: false }),
  e({ action_id: "8", title: "Orbit", outcome: "published" }),
  e({ action_id: "9", entry_type: "plan", title: "Pro", outcome: "skipped_error", reason: "CTA is already there; edit it instead", ready: false }),
  e({ action_id: "10", title: "Old news", outcome: "unpublished", type: "unpublish", gone: true }),
];

export function ReleaseSections({ Section, Demo }: {
  Section: (p: { title: string; children: ReactNode; wide?: boolean }) => ReactNode;
  Demo: (p: { label: string; children: ReactNode; wide?: boolean }) => ReactNode;
}) {
  const [toggle, setToggle] = useState<ActionType>("publish");
  const [dialog, setDialog] = useState<null | "new" | "error" | "edit" | "add" | "addMany" | "addNone">(null);
  const [draft, setDraft] = useState<ReleaseDraft>({ name: "Weekly plans", mode: "all_or_nothing" });
  const [pick, setPick] = useState("");
  const [action, setAction] = useState<ActionType>("publish");
  const releases = [{ id: "2", name: "Launch day" }, { id: "4", name: "Nothing yet" }];
  const open = (k: typeof dialog, d?: ReleaseDraft) => { if (d) setDraft(d); setDialog(k); };
  const button = "rounded border border-neutral-200 px-3 py-1";
  return (
    <Section title="Releases (chunk 14)" wide>
      <Demo label="chips">
        <div className="flex flex-wrap gap-2">
          {(["empty", "ready", "blocked", "done", "partial", "failed"] as const).map((k) => <ReleaseChip key={k} kind={k} />)}
          <ReleaseChip kind={null} />
        </div>
      </Demo>
      <Demo label="Publish | Unpublish toggle">
        <div className="flex flex-col items-start gap-2">
          <ActionToggle value={toggle} onChange={setToggle} />
          <ActionToggle value="unpublish" disabled />
        </div>
      </Demo>
      <Demo label="Releases list: Planned (ready, blocked, long name, empty)" wide>
        <ReleasesTable tab="planned" rows={PLANNED} loading={false} readiness={READINESS} onOpen={none} />
      </Demo>
      <Demo label="Releases list: Planned, readiness still loading / loading rows" wide>
        <ReleasesTable tab="planned" rows={PLANNED.slice(0, 2)} loading={false} readiness={null} onOpen={none} />
        <ReleasesTable tab="planned" rows={[]} loading readiness={null} onOpen={none} />
      </Demo>
      <Demo label="Releases list: Done (done, partial, failed)" wide>
        <ReleasesTable tab="done" rows={DONE} loading={false} readiness={null} onOpen={none} />
      </Demo>
      <Demo label="Release entries, planned: ready, not ready with its reason, deleted entry, stage" wide>
        <EntriesGroup title="Article" rows={PLANNED_ROWS} planned mayChange={(r) => r.locale !== "fr"} onSwitch={none} onRemove={none} />
      </Demo>
      <Demo label="Release entries, frozen: validation error, waiting on others, done, error, deleted" wide>
        <EntriesGroup title="All" rows={FROZEN_ROWS} planned={false} mayChange={() => false} onSwitch={none} onRemove={none} />
      </Demo>
      <Demo label="entry status cells">
        <div className="flex flex-col gap-3">
          <EntryStatus planned ready />
          <EntryStatus planned ready={false} problem="Description is required" />
          <EntryStatus planned={false} ready outcome="published" />
          <EntryStatus planned={false} ready={false} outcome="skipped_held" />
          <EntryStatus planned={false} ready={false} outcome="skipped_not_allowed" reason="Edna Editor may no longer publish entries in English (en)" />
        </div>
      </Demo>
      <Demo label="release form: new, errors, edit">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => open("new", { name: "", mode: "all_or_nothing" })}>New release</button>
          <button type="button" className={button} onClick={() => open("error", { name: "Spring launch", mode: "all_or_nothing" })}>With an error</button>
          <button type="button" className={button} onClick={() => open("edit", { id: "3", name: "Weekly plans", mode: "allow_partial" })}>Edit release</button>
        </div>
      </Demo>
      <Demo label="Add to release: one entry, several, none to pick">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => open("add")}>One entry</button>
          <button type="button" className={button} onClick={() => open("addMany")}>Three entries</button>
          <button type="button" className={button} onClick={() => open("addNone")}>No releases</button>
        </div>
      </Demo>
      <Demo label="edit view's Releases box: will publish, will unpublish, not ready (publisher)">
        <div className="w-72">
          <ReleasesPanelView canManage onRemove={none} onOpen={none} items={[
            { action_id: "1", release_id: "1", release_name: "Spring launch", type: "publish" },
            { action_id: "2", release_id: "3", release_name: "Weekly plans", type: "unpublish" },
            { action_id: "3", release_id: "2", release_name: "Launch day", type: "publish", problem: "Description is required" },
          ]} />
        </div>
      </Demo>
      <Demo label="edit view's Releases box: an author, read-only (Q1)">
        <div className="w-72">
          <ReleasesPanelView canManage={false} onOpen={none} items={[{ action_id: "1", release_id: "1", release_name: "Spring launch", type: "publish" }]} />
        </div>
      </Demo>
      <Demo label='list column "To be released in": none, one, two (click)'>
        <div className="flex flex-col gap-2">
          <ReleaseListCellView items={[]} onOpen={none} />
          <ReleaseListCellView items={[{ release_id: "1", release_name: "Spring launch", type: "unpublish" }]} onOpen={none} />
          <ReleaseListCellView items={[{ release_id: "1", release_name: "Spring launch", type: "publish" }, { release_id: "2", release_name: "Launch day", type: "publish" }]} onOpen={none} />
        </div>
      </Demo>

      {(dialog === "new" || dialog === "edit") && <ReleaseFormView draft={draft} onChange={setDraft} onCancel={() => setDialog(null)} onSubmit={() => setDialog(null)} />}
      {dialog === "error" && <ReleaseFormView draft={draft} onChange={setDraft} nameError={`A planned release is already called "${draft.name}"`} onCancel={() => setDialog(null)} onSubmit={none} />}
      {(dialog === "add" || dialog === "addMany") && (
        <AddToReleaseView many={dialog === "addMany"} releases={releases} value={pick} action={action} onPick={setPick} onAction={setAction}
          onCancel={() => setDialog(null)} onContinue={() => setDialog(null)} onOpenList={none} onNewRelease={() => setDialog("new")} />
      )}
      {dialog === "addNone" && (
        <AddToReleaseView many={false} releases={[]} value="" action="publish" onPick={none} onAction={none}
          onCancel={() => setDialog(null)} onContinue={none} onOpenList={none} onNewRelease={() => open("new", { name: "", mode: "all_or_nothing" })} />
      )}
    </Section>
  );
}

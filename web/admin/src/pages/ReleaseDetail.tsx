import { Dialog } from "@ark-ui/react/dialog";
import { Menu } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { ChevronLeft, Ellipsis, ExternalLink, Pencil, Send, Trash2, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { observer, useCollection, useRecord } from "@vantage-ui/client/react";
import { editPath, findType } from "../contentTypes";
import { useDb } from "../db";
import { useLocales } from "../locales";
import { mayPublish, mayPublishIn, usePerson } from "../person";
import {
  MODE_LABEL, blockedReason, isSkipped, ranText, releaseDate, releaseDay, releasesPath, releasePath,
  useReleaseCheck, useReleaseRights, type ActionType, type ChipKind, type EntryCheck, type Readiness, type ReleaseMode,
} from "../releases";
import { SimpleSelect, StatusBadge, Tip } from "../components/ui";
import { ActionToggle, EntryStatus, ReleaseChip, ReleaseFormDialog, typeName } from "../components/releases";
import { NoPermissions } from "../components/NoPermissions";
import { showToast } from "../components/Toaster";

/*
 * One release (chunk 14). Planned: its entries with their readiness worked out now
 * (check_release, asked again whenever an entry is added, switched or removed, by anyone, and when
 * the window gets the focus back), Publish (disabled with its reason while blocked or empty), the
 * Publish / Unpublish toggle, Remove from release, Edit and Delete. Done, Partial or Failed: what
 * each entry did, with its reason, and "Create release from skipped" (Q11).
 * Spec: agents/chunks/14-releases/notes/screens.md §3, mockups/release-detail.approved.png
 */

type Group = "type" | "locale" | "action";
type Filter = "all" | "ready" | "not_ready" | "released" | "skipped";

export function ReleaseDetail() {
  const { releaseId } = useParams();
  const person = usePerson();
  if (person && !mayPublish(person)) {
    return <main className="min-w-0 flex-1 overflow-auto"><NoPermissions kind="notFound" message="Releases are for people who publish entries." /></main>;
  }
  return <ReleaseScreen key={releaseId} releaseId={releaseId ?? ""} />;
}

const ReleaseScreen = observer(({ releaseId }: { releaseId: string }) => {
  const db = useDb();
  const navigate = useNavigate();
  const person = usePerson();
  const { name: localeName } = useLocales();
  const ref = useMemo(() => db.releases.ref(releaseId), [db, releaseId]);
  const { value: rel, status } = useRecord(ref);
  const actions = useCollection(db.release_actions.where({ release_id: releaseId }).sort("created_at", "asc"));  // Ask again when an entry is added, switched or removed, or the release changes (it ran).
  // Asked once both have loaded (not once per step of the loading), then on every change.
  const loaded = Boolean(rel) && actions.loadState !== "loading";
  const watch = `${actions.items.map((a) => `${a.id}:${a.type}:${a.outcome ?? ""}`).join(",")}|${rel?.state ?? ""}|${rel?.updated_at ?? ""}`;
  const { check, error: checkError, reload } = useReleaseCheck(loaded ? releaseId : null, watch);
  const locales = [...new Set(actions.items.map((a) => a.locale ?? ""))].sort().join(",");
  const rights = useReleaseRights(loaded ? releaseId : null, locales);
  const [filter, setFilter] = useState<Filter>("all");
  const [group, setGroup] = useState<Group>("type");
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);

  if (status === "missing" || status === "error") {
    return <main className="min-w-0 flex-1 overflow-auto"><NoPermissions kind="notFound" backTo={releasesPath} message="This release no longer exists." /></main>;
  }
  if (!rel) return <main className="min-w-0 flex-1 overflow-auto px-10 py-8"><div className="h-6 w-1/3 animate-pulse rounded bg-neutral-150" /></main>;

  const planned = rel.state === "planned";
  const readiness: Readiness | null = planned && check ? (check.readiness as Readiness) : null;
  const chip: ChipKind | null = planned ? readiness : (rel.state as ChipKind);
  const entries: EntryCheck[] = check?.entries ?? [];
  const n = check?.total ?? actions.items.length;
  const reason = planned ? blockedReason(readiness, rel.release_mode as ReleaseMode) : null;
  const canManage = rights?.manage === true;
  const canPublish = planned && rights?.publish === true && readiness !== null && readiness !== "blocked" && readiness !== "empty";
  const publishHint = !planned ? null : rights && !rights.publish ? rights.refusal ?? "You may not publish this release" : reason;

  async function publish() {
    if (busy) return;
    setBusy(true);
    const o = await db.run.release_publish.start({ release_id: Number(releaseId) }).done;
    setBusy(false);
    if (!o.ok) { showToast(o.error.message, "error"); reload(); return; }
    const r = o.value as { state: string; message: string };
    showToast(r.message, r.state === "failed" ? "error" : "success");
  }
  async function fromSkipped() {
    const o = await db.run.release_from_skipped.start({ release_id: Number(releaseId) }).done;
    if (!o.ok) { showToast(o.error.message, "error"); return; }
    const r = o.value as { id: number; added: number };
    showToast(`New release with ${r.added} ${r.added === 1 ? "entry" : "entries"}`);
    navigate(releasePath(r.id));
  }
  async function remove(actionId: string) {
    const o = await db.run.remove_from_release.start({ action_id: Number(actionId) }).done;
    if (!o.ok) showToast(o.error.message, "error");
    else showToast("Entry removed from release");
  }
  async function switchType(actionId: string, t: ActionType) {
    const o = await db.run.set_release_action_type.start({ action_id: Number(actionId), action_type: t }).done;
    if (!o.ok) showToast(o.error.message, "error");
  }

  const counts = {
    all: entries.length,
    ready: entries.filter((e) => e.ready).length,
    not_ready: entries.filter((e) => !e.ready).length,
    released: entries.filter((e) => e.outcome === "published" || e.outcome === "unpublished").length,
    skipped: entries.filter((e) => isSkipped(e.outcome)).length,
  };
  const tabs: Filter[] = planned ? ["all", "ready", "not_ready"] : ["all", "released", "skipped"];
  const tabLabel: Record<Filter, string> = { all: "All", ready: "Ready", not_ready: "Not ready", released: "Released", skipped: "Skipped" };
  const shown = entries.filter((e) =>
    filter === "all" ? true : filter === "ready" ? e.ready : filter === "not_ready" ? !e.ready
      : filter === "released" ? e.outcome === "published" || e.outcome === "unpublished" : isSkipped(e.outcome));
  // Grouping is presentation of the rows the server sent for this release (at most 100).
  const groups = new Map<string, EntryCheck[]>();
  for (const e of shown) {
    const k = group === "type" ? typeName(e.entry_type) : group === "locale" ? (e.locale ? localeName(e.locale) : "No locale") : e.type === "publish" ? "Publish" : "Unpublish";
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }

  return (
    <main className="min-w-0 flex-1 overflow-auto px-10 py-8">
      <Link to={releasesPath} className="mb-3 flex items-center gap-1 text-sm font-semibold text-primary-600 hover:underline"><ChevronLeft size={14} /> Releases</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-[2rem] font-semibold leading-tight text-neutral-800">{rel.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-neutral-600">
            <span>{n === 0 ? "No entries" : `${n} ${n === 1 ? "entry" : "entries"}`}</span>
            {!planned && <span>· Ran on {releaseDate(rel.released_at)}</span>}
            <span>·</span> <ReleaseChip kind={chip} />
            {!planned && <span>· {ranText(rel)}{(rel.skipped_count ?? 0) > 0 ? ` · ${rel.skipped_count} skipped` : ""}</span>}
            <span>· {MODE_LABEL[(rel.release_mode ?? "all_or_nothing") as ReleaseMode]}</span>
          </p>
          <p className="text-sm text-neutral-600">Created {releaseDay(rel.created_at)}{rel["created_by.name"] ? ` by ${rel["created_by.name"]}` : ""}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            {planned && canManage && (
              <Menu.Root onSelect={(d) => { if (d.value === "edit") setEditing(true); else if (d.value === "delete") setDeleting(true); }}>
                <Menu.Trigger aria-label="Release actions" className="flex h-9 w-9 items-center justify-center rounded border border-neutral-200 bg-neutral-0 text-neutral-600 hover:border-neutral-500">
                  <Ellipsis size={16} />
                </Menu.Trigger>
                <Portal>
                  <Menu.Positioner>
                    <Menu.Content className="z-50 min-w-40 rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
                      <Menu.Item value="edit" className="flex cursor-pointer items-center gap-2 px-3 py-1.5 data-[highlighted]:bg-primary-100"><Pencil size={14} /> Edit</Menu.Item>
                      <Menu.Item value="delete" className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-red-600 data-[highlighted]:bg-primary-100"><Trash2 size={14} /> Delete</Menu.Item>
                    </Menu.Content>
                  </Menu.Positioner>
                </Portal>
              </Menu.Root>
            )}
            {planned && (
              <Tip label={publishHint ?? "Publish every entry of this release now"}>
                <span>
                  <button type="button" disabled={!canPublish || busy} onClick={() => { void publish(); }}
                    className="flex items-center gap-2 rounded bg-primary-600 px-4 py-2 font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50">
                    <Send size={14} /> {busy ? "Publishing…" : "Publish"}
                  </button>
                </span>
              </Tip>
            )}
            {!planned && canManage && (rel.state === "partial" || rel.state === "failed") && (
              <button type="button" onClick={() => { void fromSkipped(); }}
                className="rounded border border-neutral-200 bg-neutral-0 px-4 py-2 font-semibold text-neutral-800 hover:border-neutral-500">
                Create release from skipped
              </button>
            )}
          </div>
          {planned && publishHint && <p className="max-w-md text-right text-sm text-neutral-600">{publishHint}</p>}
        </div>
      </div>

      {checkError && <p role="alert" className="mt-4 rounded border border-red-200 bg-red-50 px-4 py-2 text-red-700">{checkError}</p>}

      {n === 0 && check ? (
        <div className="mt-6 flex flex-col items-center gap-3 rounded-md border border-dashed border-neutral-200 px-6 py-14 text-center text-neutral-600">
          {planned ? (
            <>
              <p>This release is empty. Open the Content Manager, select an entry and add it to the release.</p>
              <Link to="/content-manager" className="rounded border border-neutral-200 bg-neutral-0 px-4 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500">Open the Content Manager</Link>
            </>
          ) : <p>This release ran with no entries.</p>}
        </div>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-end justify-between gap-3 border-b border-neutral-150">
            <div role="tablist" aria-label="Entries" className="flex gap-1">
              {tabs.map((t) => (
                <button key={t} role="tab" type="button" aria-selected={filter === t} onClick={() => setFilter(t)}
                  className={`-mb-px border-b-2 px-4 py-2 ${filter === t ? "border-primary-600 font-semibold text-neutral-800" : "border-transparent text-neutral-600 hover:text-neutral-800"}`}>
                  {tabLabel[t]} ({check ? counts[t] : "…"})
                </button>
              ))}
            </div>
            <div className="pb-2">
              <SimpleSelect ariaLabel="Group by" value={group} onChange={(v) => setGroup(v as Group)}
                options={[{ value: "type", label: "Group by Content-Types" }, { value: "locale", label: "Group by Locales" }, { value: "action", label: "Group by Actions" }]} />
            </div>
          </div>
          {!check && !checkError && <div className="mt-6 h-24 animate-pulse rounded-md bg-neutral-150" />}
          {[...groups.entries()].map(([title, rows]) => (
            <EntriesGroup key={title} title={title} rows={rows} planned={planned}
              mayChange={(e) => planned && canManage && mayPublishIn(person, e.locale)}
              onSwitch={(id, t) => { void switchType(id, t); }} onRemove={(id) => { void remove(id); }} />
          ))}
          {check && shown.length === 0 && <p className="mt-6 text-neutral-600">No entries here.</p>}
        </>
      )}

      {editing && (
        <ReleaseFormDialog initial={{ id: releaseId, name: rel.name ?? "", mode: (rel.release_mode ?? "all_or_nothing") as ReleaseMode }}
          onClose={() => setEditing(false)} onSaved={() => { setEditing(false); showToast("Release saved"); }} />
      )}
      {deleting && (
        <ConfirmDelete onCancel={() => setDeleting(false)} onConfirm={async () => {
          const o = await db.run.delete_release.start({ release_id: Number(releaseId) }).done;
          if (!o.ok) { showToast(o.error.message, "error"); setDeleting(false); return; }
          showToast("Release deleted");
          navigate(releasesPath);
        }} />
      )}
    </main>
  );
});

/** One group's table: name and status, locale, content-type, action, readiness or outcome, menu. */
export const EntriesGroup = observer(({ title, rows, planned, mayChange, onSwitch, onRemove }: {
  title: string; rows: EntryCheck[]; planned: boolean; mayChange: (e: EntryCheck) => boolean;
  onSwitch: (actionId: string, t: ActionType) => void; onRemove: (actionId: string) => void;
}) => {
  const { name } = useLocales();
  const th = "h-10 px-4 text-left text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap text-neutral-600";
  return (
    <section className="mt-6">
      <h2 className="mb-2 font-semibold text-neutral-800">{title}</h2>
      <div className="overflow-x-auto rounded-md bg-neutral-0 shadow-sm">
        <table className="w-full min-w-[52rem] table-fixed border-collapse">
          <colgroup>
            <col />
            <col style={{ width: "8rem" }} />
            <col style={{ width: "7.5rem" }} />
            <col style={{ width: "10.5rem" }} />
            <col style={{ width: "12rem" }} />
            <col style={{ width: "3rem" }} />
          </colgroup>
          <thead>
            <tr className="border-b border-neutral-150">
              <th className={th}>Name</th><th className={th}>Locale</th><th className={th}>Content-type</th>
              <th className={th}>Action</th><th className={th}>{planned ? "Status" : "Outcome"}</th><th className={th} aria-label="Entry actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => {
              const t = findType(e.entry_type);
              const href = t && !e.gone ? editPath(t, e.document_id, e.locale ?? "") : null;
              const change = mayChange(e);
              return (
                <tr key={String(e.action_id)} className="border-b border-neutral-150 align-top last:border-b-0">
                  <td className="px-4 py-2.5">
                    {e.gone ? <span className="italic text-neutral-600">Deleted entry</span>
                      : <span className="flex flex-wrap items-center gap-2"><span className="font-semibold text-neutral-800">{e.title || "Untitled"}</span>{planned && e.status && <StatusBadge status={e.status} />}</span>}
                  </td>
                  <td className="px-4 py-2.5 text-neutral-800">{e.locale ? name(e.locale) : "-"}</td>
                  <td className="px-4 py-2.5 text-neutral-800">{typeName(e.entry_type)}</td>
                  <td className="px-4 py-2">
                    {planned && change
                      ? <ActionToggle value={e.type} onChange={(v) => onSwitch(String(e.action_id), v)} label={`Action for ${e.title ?? "entry"}`} />
                      : <span className="text-neutral-800">{e.type === "publish" ? "Publish" : "Unpublish"}</span>}
                  </td>
                  <td className="px-4 py-2.5"><EntryStatus planned={planned} ready={e.ready} problem={e.problem} outcome={e.outcome} reason={e.reason} /></td>
                  <td className="px-2 py-2">
                    {(href || (planned && change)) && (
                      <Menu.Root onSelect={(d) => { if (d.value === "remove") onRemove(String(e.action_id)); }}>
                        <Menu.Trigger aria-label={`More for ${e.title ?? "entry"}`} className="flex h-8 w-8 items-center justify-center rounded text-neutral-600 hover:bg-neutral-150">
                          <Ellipsis size={16} />
                        </Menu.Trigger>
                        <Portal>
                          <Menu.Positioner>
                            <Menu.Content className="z-50 min-w-48 rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
                              {href && <Menu.Item value="open" asChild><Link to={href} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 data-[highlighted]:bg-primary-100"><ExternalLink size={14} /> Open entry</Link></Menu.Item>}
                              {planned && change && <Menu.Item value="remove" className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-red-600 data-[highlighted]:bg-primary-100"><Trash2 size={14} /> Remove from release</Menu.Item>}
                            </Menu.Content>
                          </Menu.Positioner>
                        </Portal>
                      </Menu.Root>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
});

function ConfirmDelete({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => Promise<void> }) {
  const [pending, setPending] = useState(false);
  return (
    <Dialog.Root open onOpenChange={(d) => !d.open && onCancel()} role="alertdialog">
      <Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
        <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center">
          <Dialog.Content className="w-[26rem] rounded-md bg-neutral-0 shadow-xl">
            <Dialog.Title className="border-b border-neutral-150 px-6 py-4 text-center font-semibold text-neutral-800">Confirmation</Dialog.Title>
            <div className="flex flex-col items-center gap-3 px-6 py-5 text-center text-neutral-800">
              <TriangleAlert size={24} className="text-red-600" />
              <Dialog.Description>Are you sure you want to delete this release?</Dialog.Description>
            </div>
            <div className="flex justify-between gap-2 border-t border-neutral-150 bg-neutral-100 px-6 py-3">
              <Dialog.CloseTrigger className="rounded border border-neutral-200 bg-neutral-0 px-4 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500">Cancel</Dialog.CloseTrigger>
              <button type="button" disabled={pending} onClick={() => { setPending(true); void onConfirm().finally(() => setPending(false)); }}
                className="rounded bg-red-600 px-4 py-1.5 font-semibold text-white hover:bg-red-700 disabled:opacity-60">
                {pending ? "Deleting…" : "Confirm"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

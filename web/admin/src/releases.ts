import { useEffect, useState } from "react";
import { useDb } from "./db";

/*
 * Releases (chunk 14): words, labels and the server calls the screens share. Readiness is never
 * stored: check_release (one release) and release_readiness (a page of them) work it out from the
 * current drafts when asked; the screens ask again when the release's entries change (live) and
 * when the window gets the focus back (a draft edited elsewhere).
 * Spec: agents/chunks/14-releases/notes/screens.md, model.md
 */

export type ReleaseState = "planned" | "done" | "partial" | "failed";
export type Readiness = "empty" | "ready" | "blocked";
export type ReleaseMode = "all_or_nothing" | "allow_partial";
export type ActionType = "publish" | "unpublish";

export const MODE_LABEL: Record<ReleaseMode, string> = {
  all_or_nothing: "All required",
  allow_partial: "Allow partial",
};

/** The release form's two choices (Q2), with Strapi's words less the schedule (postponed). */
export const MODE_CHOICES: { value: ReleaseMode; label: string; help: string }[] = [
  { value: "all_or_nothing", label: "Require every entry to be ready", help: "Nothing is released unless every entry is ready." },
  { value: "allow_partial", label: "Release all ready entries", help: "Releases entries that are ready and skips the rest." },
];

/** A release's chip: its readiness while planned, its frozen state once run. */
export type ChipKind = Readiness | Exclude<ReleaseState, "planned">;
export const CHIP: Record<ChipKind, { label: string; cls: string }> = {
  empty: { label: "Empty", cls: "border-neutral-200 bg-neutral-100 text-neutral-600" },
  ready: { label: "Ready", cls: "border-[#c6f0c2] bg-[#eafbe7] text-[#2f6846]" },
  blocked: { label: "Blocked", cls: "border-amber-300 bg-amber-50 text-amber-800" },
  done: { label: "Done", cls: "border-[#c6f0c2] bg-[#eafbe7] text-[#2f6846]" },
  partial: { label: "Partial", cls: "border-amber-300 bg-amber-50 text-amber-800" },
  failed: { label: "Failed", cls: "border-red-200 bg-red-50 text-red-700" },
};

/** What a frozen entry's outcome reads as, and its explanation when it has no reason of its own. */
export const OUTCOME: Record<string, { label: string; tone: "ok" | "warn" | "bad"; help?: string }> = {
  published: { label: "Done", tone: "ok" },
  unpublished: { label: "Done", tone: "ok" },
  skipped_invalid: { label: "Validation error", tone: "bad" },
  skipped_held: {
    label: "Waiting on other entries", tone: "warn",
    help: "This release requires every entry to be ready and released together: another entry wasn't ready or couldn't be released, so none were.",
  },
  skipped_error: { label: "Error", tone: "bad" },
  skipped_missed: { label: "Server unavailable", tone: "bad", help: "The server was down at the scheduled time, so the release didn't run." },
  skipped_not_allowed: { label: "Not allowed", tone: "bad" },
};

export const isSkipped = (outcome: string | null | undefined) => Boolean(outcome && outcome.startsWith("skipped"));

/** Why Publish is off on a planned release (Strapi's words). */
export function blockedReason(readiness: Readiness | null, mode: ReleaseMode | null): string | null {
  if (readiness === "empty") return "This release is empty.";
  if (readiness !== "blocked") return null;
  return mode === "allow_partial"
    ? "Nothing in this release is ready to publish."
    : "Some entries aren't ready. This release only publishes when every entry is ready.";
}

/** "2 of 3 ready" while planned; "3 released, 1 skipped" / "Nothing released, 2 skipped" once run. */
export function entriesText(r: { state: string | null; entry_count?: number | null; published_count?: number | null; unpublished_count?: number | null; skipped_count?: number | null }, ready?: { ready: number; total: number } | null): string {
  if (r.state === "planned" || r.state === null) {
    const total = ready?.total ?? r.entry_count ?? 0;
    if (total === 0) return "0 entries";
    if (!ready) return `${total} ${total === 1 ? "entry" : "entries"}`;
    return `${ready.ready} of ${ready.total} ready`;
  }
  const released = (r.published_count ?? 0) + (r.unpublished_count ?? 0);
  const skipped = r.skipped_count ?? 0;
  const head = released === 0 ? (skipped > 0 ? "Nothing released" : "No entries") : `${released} released`;
  return skipped > 0 ? `${head}, ${skipped} skipped` : head;
}

/** "Released 3 of 4 entries" / "Nothing was released" for a frozen release's header. */
export function ranText(r: { published_count?: number | null; unpublished_count?: number | null; skipped_count?: number | null }) {
  const released = (r.published_count ?? 0) + (r.unpublished_count ?? 0);
  const skipped = r.skipped_count ?? 0;
  if (released === 0) return skipped > 0 ? "Nothing was released" : "Ran with no entries";
  return `Released ${released} of ${released + skipped} entries`;
}

const dateTime = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dateOnly = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
/** "Sun 1 Feb 2026, 12:00" in the person's own time zone. */
export const releaseDate = (iso: string | null | undefined) => (iso ? dateTime.format(new Date(iso)) : "-");
export const releaseDay = (iso: string | null | undefined) => (iso ? dateOnly.format(new Date(iso)) : "-");

/* ---------- server answers ---------- */

export type EntryCheck = {
  action_id: number | string;
  type: ActionType;
  entry_type: string;
  document_id: string;
  locale: string | null;
  title: string | null;
  status: string | null;
  ready: boolean;
  problem: string | null;
  gone: boolean;
  outcome: string | null;
  reason: string | null;
};
export type ReleaseCheck = { state: ReleaseState; readiness: string; total: number; ready: number; entries: EntryCheck[] };
export type ReadinessRow = { id: number | string; total: number; ready: number; readiness: Readiness };
export type ReleaseRights = { manage: boolean; publish: boolean; refusal?: string | null };

/** Asks again when the window gets the focus back: drafts may have changed elsewhere. */
function useFocusTick() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((n) => n + 1);
    window.addEventListener("focus", on);
    return () => window.removeEventListener("focus", on);
  }, []);
  return tick;
}

/** One release's readiness and entries (check_release); `watch` changes ask again. */
export function useReleaseCheck(releaseId: string | null, watch: string) {
  const db = useDb();
  const focus = useFocusTick();
  const [state, setState] = useState<{ key: string; check: ReleaseCheck | null; error: string | null }>({ key: "", check: null, error: null });
  const [tick, setTick] = useState(0);
  const key = releaseId ?? "";
  useEffect(() => {
    if (!releaseId) return;
    let live = true;
    void db.run.check_release.start({ release_id: Number(releaseId) }).done.then((o) => {
      if (!live) return;
      if (!o.ok) setState({ key, check: null, error: o.error.message });
      else setState({ key, check: o.value as unknown as ReleaseCheck, error: null });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, key, watch, tick, focus]);
  const current = state.key === key ? state : { check: null, error: null };
  return { check: current.check, error: current.error, reload: () => setTick((n) => n + 1) };
}

/** Readiness of the planned releases on a page (release_readiness), by release id. */
export function useReadiness(ids: string[], watch: string): Record<string, ReadinessRow> | null {
  const db = useDb();
  const focus = useFocusTick();
  const key = ids.join(",");
  const [state, setState] = useState<{ key: string; rows: Record<string, ReadinessRow> | null }>({ key: "\u0000", rows: null });
  useEffect(() => {
    if (ids.length === 0) { setState({ key, rows: {} }); return; }
    let live = true;
    void db.run.release_readiness.start({ release_ids: ids.map(Number) }).done.then((o) => {
      if (!live) return;
      const list = o.ok ? ((o.value as { releases?: ReadinessRow[] }).releases ?? []) : [];
      setState({ key, rows: Object.fromEntries(list.map((r) => [String(r.id), r])) });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, key, watch, focus]);
  return state.key === key ? state.rows : null;
}

/** What this person may do on a release page (release_rights); null while it loads, or while
 *  `releaseId` is null. */
export function useReleaseRights(releaseId: string | null, watch = ""): ReleaseRights | null {
  const db = useDb();
  const [state, setState] = useState<{ key: string; rights: ReleaseRights | null }>({ key: "\u0000", rights: null });
  const key = `${releaseId ?? ""}|${watch}`;
  useEffect(() => {
    if (!releaseId) return undefined;   // not asked until the page knows its release
    let live = true;
    void db.run.release_rights.start({ release_id: Number(releaseId) }).done.then((o) => {
      if (!live) return;
      setState({ key, rights: o.ok ? (o.value as ReleaseRights) : { manage: false, publish: false, refusal: o.error.message } });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, key]);
  return state.key === key ? state.rights : null;
}

export const releasesPath = "/plugins/content-releases";
export const releasePath = (id: string | number) => `${releasesPath}/${id}`;

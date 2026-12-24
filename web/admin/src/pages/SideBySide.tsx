import { observer, useCollection } from "@vantage-ui/client/react";
import { ArrowLeft, ArrowRight, Globe, Info, Pencil, Plus, RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { editPath, findType, type ContentType } from "../contentTypes";
import { entityOf, useDb, type ContentRow } from "../db";
import { useRecordActionsOf } from "../person";
import { fullDate, shortDate } from "../format";
import { useLocales } from "../locales";
import { createLocalePath, plainText, wordDiff } from "../translations";
import { recordVersion } from "../history";
import { TranslationBadge } from "./Translations";
import { EditSkeleton } from "./EditView";
import { BlocksEditor } from "../components/edit/BlocksEditor";
import { FieldFor, refusalText } from "../components/edit/form";
import { useFieldRules, useUnsavedGuard } from "../components/edit/hooks";
import { UnsavedDialog } from "../components/edit/panels";
import { showToast } from "../components/Toaster";
import { SimpleSelect, StatusBadge, Tip } from "../components/ui";

/*
 * Side-by-side translation (ours, accepted extra): the source locale beside the target, field
 * by field, components and blocks included, with what changed in the source since the target
 * was last marked translated. `translation_diff` (one run) gives the rows; the right column
 * edits the target's own records (entry and component rows) and Save patches the changed ones;
 * Mark as translated saves first, then records the source as it is now. Live: a change to the
 * source re-runs the comparison. Wireframe: agents/chunks/07-translations/mockups/
 * side-by-side.approved.png. Spec: notes/side-by-side.md.
 */

export type DiffField = {
  path: string;
  label: string;
  kind: string;
  values: string[] | null;
  source: unknown;
  source_then: unknown;
  changed: boolean;
  target: unknown;
  target_table: string | null;
  target_entity: string | null;
  target_id: string | number | null;
  target_field: string | null;
  only_in: "source" | "target" | null;
};

export type Diff = {
  source_locale: string;
  state: string;
  outdated: boolean;
  marked: boolean;
  translated_at: string | null;
  translated_by: string | null;
  source_updated_at: string | null;
  has_snapshot: boolean;
  fields: DiffField[];
  changed: string[];
  removed: string[];
};

/** `…/:documentId/translate` and `/single-types/:type/translate`. */
export function SideBySide() {
  const { type, documentId } = useParams();
  const [params] = useSearchParams();
  const t = findType(type);
  if (!t || !t.localized) return <Navigate to="/content-manager/translations" replace />;
  const locale = params.get("locale");
  if (!locale) return <Navigate to="/content-manager/translations" replace />;
  return t.kind === "single"
    ? <SingleDocument t={t} locale={locale} />
    : <Screen key={`${t.key}|${documentId}|${locale}`} t={t} documentId={documentId ?? ""} locale={locale} />;
}

/** A single type's document id is the one its rows share. */
const SingleDocument = observer(({ t, locale }: { t: ContentType; locale: string }) => {
  const db = useDb();
  const { items, loadState } = useCollection<ContentRow>(entityOf(db, t.entity).where({ is_list_row: true }));
  const doc = items[0]?.document_id;
  if (!doc) return <div className="px-10 py-8">{loadState === "complete" ? <p>This entry doesn't exist yet.</p> : <EditSkeleton />}</div>;
  return <Screen key={`${t.key}|${locale}`} t={t} documentId={String(doc)} locale={locale} />;
});

const singular = (t: ContentType) =>
  t.kind === "single" ? t.displayName
  : ({ Categories: "Category", FAQ: "FAQ", Redirection: "Redirection" } as Record<string, string>)[t.displayName] ?? t.displayName.replace(/s$/, "");

const isEmpty = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null) || (isEmpty(a) && isEmpty(b));

/** The group a path's row sits under: "" for the entry's own fields, else its component. */
const groupOf = (f: DiffField) => (f.path.includes(".") ? f.path.slice(0, f.path.lastIndexOf(".")) : "");
const groupLabel = (f: DiffField) => (f.label.includes(" › ") ? f.label.slice(0, f.label.lastIndexOf(" › ")) : f.label);

type Filter = "all" | "changed" | "empty";

const Screen = observer(({ t, documentId, locale }: { t: ContentType; documentId: string; locale: string }) => {
  const db = useDb();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { name, defaultCode } = useLocales();
  const { rules } = useFieldRules(t.key);

  // Every locale version of the document (its draft or only row), live: which locales exist,
  // the target's status, and the source's stamp that re-runs the comparison.
  const { items: versions, loadState } = useCollection<ContentRow>(entityOf(db, t.entity).where({ document_id: documentId, is_list_row: true }));
  const byLocale = (code: string) => versions.find((v) => v.locale === code);
  const target = byLocale(locale);
  // Chunk 09: whether this person may change or publish the target, from the server.
  const acts = useRecordActionsOf(t.key, target ? String(target.id) : null);
  const canPublish = acts === null || acts.includes("publish_entries");
  const canEdit = acts === null || acts.includes("save_entry");

  const [diff, setDiff] = useState<Diff | null>(null);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [edits, setEdits] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState<"save" | "mark" | "publish" | null>(null);
  const [liveNote, setLiveNote] = useState<string[] | null>(null);

  const from = params.get("from") ?? "";
  const sourceLocale = diff?.source_locale ?? (from || defaultCode);
  const source = byLocale(sourceLocale);
  const stamp = String(source?.[t.draftAndPublish ? "content_updated_at" : "updated_at"] ?? "");

  async function compare(reason: "open" | "live" | "after") {
    setRunning(true);
    const o = await db.run.translation_diff.start({ type: t.key, document_id: documentId, locale, from_locale: from }).done;
    setRunning(false);
    if (!o.ok) { setDiffError(refusalText(o.error.message)); setDiff(null); return; }
    const next = o.value as unknown as Diff;
    if (reason === "live" && diff) {
      const fresh = next.changed.filter((p) => !diff.changed.includes(p));
      if (fresh.length) setLiveNote(fresh.map((p) => next.fields.find((f) => f.path === p)?.label ?? p));
    }
    setDiffError(null);
    setDiff(next);
  }

  // Open, a new source locale, and whenever the source's tree changes (debounced).
  const first = useRef(true);
  useEffect(() => {
    if (!target) return;
    const h = setTimeout(() => { void compare(first.current ? "open" : "live"); first.current = false; }, first.current ? 0 : 600);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(target), from, stamp]);

  const dirtyPaths = Object.keys(edits).filter((p) => {
    const f = diff?.fields.find((x) => x.path === p);
    return f ? !same(edits[p], f.target) : !same(edits[p], target?.[p]);
  });
  const dirty = dirtyPaths.length > 0;
  const { blocker, allowNext } = useUnsavedGuard(dirty);

  const value = (f: DiffField) => (f.path in edits ? edits[f.path] : f.target);
  const set = (path: string, v: unknown) => {
    setEdits((e) => ({ ...e, [path]: v }));
    if (errors[path]) setErrors((e) => { const { [path]: _, ...rest } = e; return rest; });
  };

  // Save: one patch per changed target row (the entry's, or a component's), through the API;
  // the tables' hooks judge each one. True when all of it was written.
  async function save(): Promise<boolean> {
    if (!dirty) return true;
    const groups = new Map<string, { entity: string; id: string; fields: Record<string, unknown>; paths: Record<string, string> }>();
    for (const p of dirtyPaths) {
      const f = diff?.fields.find((x) => x.path === p);
      // Without a comparison (it failed), the right column edits the entry's own fields.
      const entity = f?.target_entity ?? t.entity;
      const id = String(f?.target_id ?? target?.id ?? "");
      const field = f?.target_field ?? p;
      const k = `${entity}|${id}`;
      if (!groups.has(k)) groups.set(k, { entity, id, fields: {}, paths: {} });
      groups.get(k)!.fields[field] = edits[p] ?? null;
      groups.get(k)!.paths[field] = p;
    }
    const failed: Record<string, string> = {};
    for (const g of groups.values()) {
      const model = await entityOf(db, g.entity).ref(g.id).load();
      if (!model) { for (const p of Object.values(g.paths)) failed[p] = "This row no longer exists"; continue; }
      const r = await model.patch(g.fields);
      if (!r.ok) {
        const msg = refusalText(r.error.message);
        const fe = (r.error.fieldErrors ?? {}) as Record<string, string>;
        for (const [field, p] of Object.entries(g.paths)) failed[p] = fe[field] ?? msg;
      }
    }
    setErrors(failed);
    if (Object.keys(failed).length) {
      showToast(Object.values(failed)[0]!, "error");
      return false;
    }
    setEdits({});
    showToast("Saved document");
    // Chunk 13: a history version of the saved translation, without waiting (best effort).
    recordVersion(db, t.key, documentId, locale);
    await compare("after");
    return true;
  }

  async function mark() {
    setBusy("mark");
    try {
      if (!(await save())) return;
      const o = await db.run.mark_translated.start({ type: t.key, document_id: documentId, locale, from_locale: sourceLocale }).done;
      if (!o.ok) { showToast(refusalText(o.error.message), "error"); return; }
      setLiveNote(null);
      showToast("Marked as translated");
      await compare("after");
    } finally { setBusy(null); }
  }

  async function publish() {
    setBusy("publish");
    try {
      if (!(await save())) return;
      const o = await db.run.publish_entries.start({ type: t.key, document_ids: [documentId], locale }).done;
      if (!o.ok) { showToast(refusalText(o.error.message), "error"); return; }
      showToast("Published document");
    } finally { setBusy(null); }
  }

  const back = (
    <button type="button" onClick={() => navigate(`/content-manager/translations?locale=${locale}`)} className="mb-3 flex items-center gap-1 text-sm font-semibold text-primary-600 hover:underline">
      <ArrowLeft size={14} /> Back to Translations
    </button>
  );
  const sourceChoices = versions.map((v) => String(v.locale)).filter((c) => c && c !== locale);
  const heading = (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-neutral-700">
      <span>{singular(t)}</span>
      <span aria-hidden>·</span>
      <SimpleSelect
        ariaLabel="Translate from"
        value={sourceLocale}
        onChange={(v) => { const n = new URLSearchParams(params); n.set("from", v); setParams(n, { replace: true }); first.current = true; }}
        options={(sourceChoices.length ? sourceChoices : [sourceLocale]).map((c) => ({ value: c, label: name(c) }))}
      />
      <ArrowRight size={16} aria-hidden />
      <span className="font-semibold text-neutral-800">{name(locale)}</span>
      <TranslationBadge state={target ? diff?.state : "missing"} />
    </div>
  );

  // State 2: no version in the target locale yet.
  if (loadState !== "loading" && versions.length > 0 && !target) {
    const src = byLocale(sourceLocale) ?? versions[0]!;
    return (
      <div className="px-10 py-8">
        {back}
        <h1 className="truncate text-[2rem] leading-tight font-semibold text-neutral-800">{String(src[t.titleColumn] ?? "") || t.displayName}</h1>
        {heading}
        <div className="mt-6 flex flex-col items-center gap-3 rounded-md border border-dashed border-neutral-200 bg-neutral-0 px-6 py-14 text-center">
          <p className="font-semibold text-neutral-800">No translation yet</p>
          <p className="text-neutral-600">This {singular(t).toLowerCase()} has no {name(locale)} version.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => navigate(createLocalePath(t, documentId, locale))} className={secondary}><Plus size={14} /> Create</button>
            <button type="button" onClick={() => navigate(createLocalePath(t, documentId, locale, String(src.locale)))} className={primary}><Globe size={14} /> Fill in from {name(String(src.locale))}</button>
          </div>
          <p className="text-sm text-neutral-600">Both open the {name(locale)} form; nothing is stored until you save.</p>
        </div>
      </div>
    );
  }
  if (!target) return <div className="px-10 py-8">{back}<EditSkeleton /></div>;

  const fields = diff?.fields ?? [];
  const counts = {
    all: fields.length,
    changed: fields.filter((f) => f.changed).length,
    empty: fields.filter((f) => f.only_in !== "source" && isEmpty(value(f)) && !isEmpty(f.source)).length,
  };
  const shown = fields.filter((f) =>
    filter === "changed" ? f.changed : filter === "empty" ? f.only_in !== "source" && isEmpty(value(f)) && !isEmpty(f.source) : true);
  const title = String(target[t.titleColumn] ?? "") || "Untitled";

  return (
    <div className="@container px-10 py-8">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[2rem] leading-tight font-semibold text-neutral-800">{title}</h1>
          {heading}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-neutral-600">
            {t.draftAndPublish && <StatusBadge status={target.status} />}
            {diff && (
              <span>
                {diff.marked ? <>Translated {shortDate(diff.translated_at)}{diff.translated_by ? ` by ${diff.translated_by}` : ""}</> : "Not marked as translated yet"}
                {diff.source_updated_at && <> · {name(diff.source_locale).replace(/ \(.*\)$/, "")} changed <Tip label={fullDate(diff.source_updated_at)}><span>{shortDate(diff.source_updated_at)}</span></Tip></>}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => navigate(createLocalePath(t, documentId, locale, sourceLocale))} className={secondary}>
            <Globe size={14} /> Fill in from {name(sourceLocale)}
          </button>
          <button type="button" onClick={() => navigate(editPath(t, documentId, locale))} className={secondary}>
            <Pencil size={14} /> Open in edit view
          </button>
        </div>
      </div>

      {liveNote && (
        <div role="status" className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900">
          <TriangleAlert size={16} className="shrink-0 text-amber-600" />
          <span className="flex-1">
            The {name(sourceLocale).replace(/ \(.*\)$/, "")} version changed while you were translating. <span className="font-semibold">{liveNote.join(", ")}</span> {liveNote.length === 1 ? "is" : "are"} now marked Changed.
          </span>
          <button type="button" onClick={() => { setFilter("changed"); setLiveNote(null); }} className={secondary}>Show changes</button>
        </div>
      )}
      {diffError && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-red-700">
          <span className="flex-1">Couldn't compare with {name(sourceLocale)}: {diffError}</span>
          <button type="button" onClick={() => void compare("open")} className={secondary}><RefreshCw size={14} /> Try again</button>
        </div>
      )}
      {diff && !diff.has_snapshot && (
        <p className="mt-4 flex items-center gap-2 rounded bg-neutral-100 px-3 py-2 text-sm text-neutral-600">
          <Info size={14} className="shrink-0" /> No record of the source at the last translation; marking it now starts tracking changes.
        </p>
      )}

      {diff && (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Show">
          {([["all", `All (${counts.all})`], ["changed", `Changed only (${counts.changed})`], ["empty", `Empty in ${name(locale).replace(/ \(.*\)$/, "")} (${counts.empty})`]] as [Filter, string][]).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
              className={`rounded-full border px-3 py-1 text-sm font-semibold ${filter === k ? "border-primary-600 bg-primary-100 text-primary-700" : "border-neutral-200 bg-neutral-0 text-neutral-700 hover:border-neutral-500"}`}>
              {label}
            </button>
          ))}
          {running && <span className="self-center text-sm text-neutral-500">Comparing…</span>}
        </div>
      )}

      {/* Narrow (a card under 50rem): the field's name goes above its source value, so the two
          values keep the width. */}
      <div className="@container mt-4 overflow-x-auto rounded-md bg-neutral-0 shadow-sm">
        <table className="w-full min-w-[32rem] border-collapse text-left">
          <thead>
            <tr className="border-b border-neutral-150 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
              <th className="hidden h-10 w-[22%] px-4 @[50rem]:table-cell">Field</th>
              <th className="w-1/2 px-4 @[50rem]:w-[39%]">{name(sourceLocale)} — source</th>
              <th className="w-1/2 px-4 @[50rem]:w-[39%]">{name(locale)} — translation</th>
            </tr>
          </thead>
          <tbody>
            {diff ? (
              shown.map((f, i) => {
                const g = groupOf(f);
                const head = i === 0 || groupOf(shown[i - 1]!) !== g;
                return (
                  <FieldRows key={f.path} head={head ? (g === "" ? singular(t) : groupLabel(f)) : null}>
                    <tr className="border-b border-neutral-150 align-top">
                      <td className="hidden px-4 py-3 text-neutral-800 @[50rem]:table-cell">
                        <FieldName f={f} />
                      </td>
                      <td className="px-4 py-3 text-neutral-800">
                        <div className="mb-1 text-sm font-semibold @[50rem]:hidden"><FieldName f={f} /></div>
                        <SourceValue f={f} since={diff.translated_at} />
                      </td>
                      <td className="px-4 py-3">
                        {f.only_in === "source" ? (
                          <span className="text-sm text-neutral-500">Not in {name(locale)}; Fill in from {name(sourceLocale)} brings it over.</span>
                        ) : (
                          <>
                            <TargetInput f={f} value={value(f)} onChange={(v) => set(f.path, v)} error={errors[f.path]} />
                            <div className="mt-1 flex items-center justify-between gap-2 text-xs text-neutral-500">
                              <span>{isEmpty(value(f)) && !isEmpty(f.source) ? `Empty in ${name(locale).replace(/ \(.*\)$/, "")}` : f.only_in === "target" ? `Not in ${name(sourceLocale)}` : ""}</span>
                              {f.only_in !== "target" && !same(value(f), f.source) && (
                                <button type="button" onClick={() => set(f.path, f.source)} className="text-primary-600 hover:underline">Copy from source</button>
                              )}
                            </div>
                          </>
                        )}
                      </td>
                    </tr>
                  </FieldRows>
                );
              })
            ) : diffError && rules ? (
              // The comparison failed: the target's own fields still edit and save.
              // Relations (chunk 03) aren't translated: the fill carries them, Save writes the entry's.
              rules.filter((r) => r.kind !== "component" && r.kind !== "dynamic_zone" && r.kind !== "relation").map((r) => (
                <tr key={r.name} className="border-b border-neutral-150 align-top">
                  <td className="hidden px-4 py-3 text-neutral-800 @[50rem]:table-cell">{r.label}</td>
                  <td className="px-4 py-3 text-neutral-500"><div className="mb-1 text-sm font-semibold text-neutral-800 @[50rem]:hidden">{r.label}</div>—</td>
                  <td className="px-4 py-3">
                    <FieldFor rule={{ ...r, label: "" }} value={r.name in edits ? edits[r.name] : target[r.name]} onChange={(v) => set(r.name, v)} error={errors[r.name]} />
                  </td>
                </tr>
              ))
            ) : (
              <tr><td colSpan={3} className="p-6"><EditSkeleton /></td></tr>
            )}
          </tbody>
        </table>
        {diff && shown.length === 0 && <p className="py-10 text-center text-neutral-600">No field {filter === "changed" ? "changed since the last translation" : "is empty here"}.</p>}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-150 pt-4">
        <span className="text-sm text-neutral-600">{dirty ? `Unsaved changes: ${dirtyPaths.length}` : "Unsaved changes: none"}</span>
        <div className="flex gap-2">
          {canEdit && (
            <button type="button" disabled={!dirty || busy !== null} onClick={() => { setBusy("save"); void save().finally(() => setBusy(null)); }} className={secondary}>
              {busy === "save" ? "Saving…" : "Save"}
            </button>
          )}
          {canEdit && (
            <Tip label={!diff ? "Available once the source loads" : "Saves first, then records the source as it is now"}>
              <span>
                <button type="button" disabled={!diff || busy !== null} onClick={() => void mark()} className={primary}>
                  {busy === "mark" ? "Marking…" : "Mark as translated"}
                </button>
              </span>
            </Tip>
          )}
          {t.draftAndPublish && canPublish && (
            <Tip label="Saves first, then publishes this locale">
              <span>
                <button type="button" disabled={busy !== null} onClick={() => void publish()} className={secondary}>
                  {busy === "publish" ? "Publishing…" : "Publish"}
                </button>
              </span>
            </Tip>
          )}
        </div>
      </div>
      <p className="mt-2 text-sm text-neutral-500">
        Mark as translated saves first when the form has changes, then records {name(sourceLocale)} as it is now; the Changed tags then disappear.
      </p>
      <UnsavedDialog
        open={blocker.state === "blocked"}
        onCancel={() => blocker.state === "blocked" && blocker.reset()}
        onConfirm={() => { setEdits({}); allowNext(); if (blocker.state === "blocked") blocker.proceed(); }}
      />
    </div>
  );
});

const primary = "flex items-center gap-1.5 rounded bg-primary-600 px-4 py-1.5 font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "flex items-center gap-1.5 rounded border border-neutral-200 bg-neutral-0 px-3 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500 disabled:cursor-not-allowed disabled:opacity-50";

function FieldName({ f }: { f: DiffField }) {
  return (
    <>
      <span className="break-words">{f.label}</span>
      {f.changed && <span className="ml-2 inline-block rounded border border-amber-400 px-1.5 text-[11px] font-semibold text-amber-800">Changed</span>}
    </>
  );
}

function FieldRows({ head, children }: { head: string | null; children: ReactNode }) {
  return (
    <>
      {head !== null && (
        <tr className="border-b border-neutral-150 bg-neutral-100">
          <td colSpan={3} className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-neutral-600">{head}</td>
        </tr>
      )}
      {children}
    </>
  );
}

function SourceValue({ f, since }: { f: DiffField; since: string | null }) {
  const now = plainText(f.source, f.kind);
  if (f.only_in === "target") return <span className="text-neutral-500">(not in the source)</span>;
  const blocks = f.kind === "blocks" && !isEmpty(f.source);
  const body = isEmpty(f.source) ? <span className="text-neutral-500">(empty)</span> : (
    <span className={`whitespace-pre-wrap break-words ${blocks ? "block max-h-64 overflow-y-auto" : ""}`}>
      {f.changed && f.source_then !== null && f.source_then !== undefined
        ? wordDiff(plainText(f.source_then, f.kind), now).map((s, i) =>
            s.added ? <strong key={i} className="underline decoration-2">{s.text}</strong> : <span key={i}>{s.text}</span>)
        : now}
    </span>
  );
  return (
    <div className="flex flex-col gap-1">
      {f.changed && !isEmpty(f.source_then) && (
        <span className="whitespace-pre-wrap break-words text-neutral-500 line-through">{plainText(f.source_then, f.kind)}</span>
      )}
      {blocks && <span className="text-xs text-neutral-500">[rich text, read-only]</span>}
      {body}
      {f.changed && <span className="text-xs text-neutral-500">Changed since the last translation{since ? ` (${shortDate(since)})` : ""}</span>}
    </div>
  );
}

const inputCls = (error?: string) =>
  `w-full rounded border bg-neutral-0 px-3 py-2 text-neutral-800 outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary-200 ${error ? "border-red-600" : "border-neutral-200"}`;

/** The target's input for one path, by its kind. */
function TargetInput({ f, value, onChange, error }: { f: DiffField; value: unknown; onChange: (v: unknown) => void; error?: string }) {
  const str = value === null || value === undefined ? "" : String(value);
  const label = `${f.label} (translation)`;
  let input: ReactNode;
  if (f.kind === "blocks") {
    input = <BlocksEditor key={`${f.path}|${str === "" ? "empty" : "set"}`} label="" value={str || null} onChange={(j) => onChange(j)} error={error} />;
  } else if (f.kind === "text" || (f.kind === "string" && str.length > 60) || f.kind === "json") {
    input = <textarea aria-label={label} value={str} rows={Math.min(8, Math.max(2, Math.ceil(str.length / 45)))} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)} className={inputCls(error)} />;
  } else if (f.kind === "int") {
    input = <input aria-label={label} type="number" value={str} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} className={inputCls(error)} />;
  } else if (f.kind === "bool") {
    input = <input aria-label={label} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-primary-600" />;
  } else if (f.kind === "enum") {
    input = (
      <select aria-label={label} value={str} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)} className={inputCls(error)}>
        <option value="">-</option>
        {(f.values ?? []).map((v) => <option key={v} value={v}>{v}</option>)}
      </select>
    );
  } else {
    input = <input aria-label={label} value={str} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)} className={inputCls(error)} />;
  }
  return (
    <div className="flex flex-col gap-1">
      {input}
      {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
    </div>
  );
}

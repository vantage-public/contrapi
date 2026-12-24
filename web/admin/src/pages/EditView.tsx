import { Dialog } from "@ark-ui/react/dialog";
import { Menu } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { observer, useCollection, useCount, useServo, useWindow } from "@vantage-ui/client/react";
import { ArrowLeft, CheckCheck, Columns2, Copy, Ellipsis, EyeOff, History, ListChecks, Lock, ExternalLink, PackageCheck, Trash2, Undo2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams, type Blocker } from "react-router";
import { editPath, findType, listPath, type ContentType } from "../contentTypes";
import { entityOf, useDb, type ContentRow } from "../db";
import { has, mayPublishIn, usePerson, useRecordActionsOf, type Person, type RecordAction } from "../person";
import { AddToReleaseDialog, ReleasesPanel } from "../components/releases";
import { NoPermissions } from "../components/NoPermissions";
import { listQuery } from "../filters";
import { useLocales } from "../locales";
import { translatePath } from "../translations";
import { DeleteDialog, deletedText, type DeleteRequest } from "../components/DeleteDialog";
import { showToast } from "../components/Toaster";
import { LocalePicker, StatusBadge, Tip } from "../components/ui";
import { LocaleSwitcher } from "../components/LocaleSwitcher";
import { FillButton, FillDialog, PendingCopy, type PendingFill } from "../components/FillFromLocale";
import { BulkLocaleDialog } from "../components/BulkLocale";
import { FieldFor, FormGrid, VALIDATION_TOAST, refusalText } from "../components/edit/form";
import { cachedRules, loadRules, useEditShortcuts, useFieldRules, useLeaveWarning, useUnsavedGuard } from "../components/edit/hooks";
import { ComponentDraft, ROOT, isComponentRule, isZoneRule, type RowModel, type Writer } from "../components/edit/componentDraft";
import { ComponentArea, ComponentsProvider, useDraftVersion } from "../components/edit/components";
import { MediaListArea, isMediaListRule } from "../components/media/field";
import { DynamicZoneField } from "../components/edit/dynamicZone";
import {
  ChangedElsewhereBanner, ClashNotice, EntryNavigator, EntryPanel, InformationPanel, ShortcutsSheet, UnsavedDialog,
  type ElsewhereState, type PublishState,
} from "../components/edit/panels";
import { DiscardDialog, DraftRelationsDialog, EditTabs, UnpublishDialog } from "../components/edit/publish";
import type { FieldRule } from "../components/edit/fields";
import { ReviewPanel, useReviewFilterInfo, useReviewOptions, useReviewTypes, useStages } from "../review";
import { RelationField, StoringRelationField, useRelations } from "../components/edit/relations/RelationField";
import {
  RelationDraft, entryErrors, isInverseListRule, isRelationRule, isStoringListRule, isToOneRule, toOneColumns, type RelationRule,
} from "../components/edit/relations/relationDraft";
import { ReadOnlyRelated, RelatedEntryContext, type CreateRequest, type RelatedTarget } from "../components/edit/relations/related";
import { historyPath, recordVersion } from "../history";
import { PreviewPanel } from "../components/preview";
import { previewPath, type PreviewStatus } from "../preview";

/*
 * The edit view (agents/chunks/02-edit-view/notes/): one screen for creating, editing and the
 * single types. Editing writes the record's draft (`useServo`) and Save sends only the changed
 * fields (`$flash()`); the content tables' hooks hold every rule. Creating calls create_entry.
 */

type NavState = { renamed?: Record<string, string>; from?: Record<string, string> } | null;

const editableNames = (t: ContentType) => t.edit.flat().filter((c) => !("placeholder" in c)).map((c) => c.name);
const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);

/** Component rows are saved as record writes through the API (chunk 04, web-form.md "Save"). */
function apiWriter(db: ReturnType<typeof useDb>): Writer {
  return {
    create: (entity, values) => entityOf(db, entity).create(values),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    patch: (model, fields) => (model as any).patch(fields),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    remove: (model) => (model as any).delete(),
    children: async (entity, column, parentId) => {
      const c = await entityOf(db, entity).where({ [column]: parentId }).load();
      return [...c.elements] as RowModel[];
    },
    rules: (table) => loadRules(db, table),
  };
}

/**
 * Chunk 03: the inverse relation lists of the entry (product.plans, product.categories), saved
 * after the entry and its components: each write is judged on the entry it changes. True when
 * all of them were written; a refusal stays staged with its message under the field.
 */
async function saveRelations(relations: RelationDraft, rules: FieldRule[] | null, documentId: string, w: Writer) {
  let message: string | null = null;
  for (const r of (rules ?? []).filter(isInverseListRule)) {
    const out = await relations.save(r.name, r, documentId, w);
    if (!out.ok) message ??= out.message;
  }
  return message;
}

/** The toast for a save whose component writes were partly refused. */
const componentToast = (out: { fieldErrors: boolean; message: string | null }) =>
  out.fieldErrors ? VALIDATION_TOAST : refusalText(out.message ?? "Some components weren't saved");

/** `/content-manager/collection-types/:type/:documentId` and `/single-types/:type`. */
export function EditView() {
  const { type, documentId } = useParams();
  const [params] = useSearchParams();
  const t = findType(type);
  if (!t) return <Navigate to="/content-manager" replace />;
  if (t.kind === "single" && documentId) return <Navigate to={`/content-manager/single-types/${t.key}`} replace />;
  if (t.kind === "collection" && !documentId) return <Navigate to={`/content-manager/collection-types/${t.key}`} replace />;
  const { defaultCode } = useLocales();
  const locale = t.localized ? params.get("locale") ?? defaultCode : defaultCode;
  return <EditScreen key={`${t.key}|${documentId ?? ""}|${locale}`} t={t} documentId={documentId ?? null} locale={locale} />;
}

/** `/content-manager/collection-types/:type/create`. */
export function CreateView() {
  const { type } = useParams();
  const [params] = useSearchParams();
  const t = findType(type);
  if (!t) return <Navigate to="/content-manager" replace />;
  if (t.kind === "single") return <Navigate to={`/content-manager/single-types/${t.key}`} replace />;
  const { defaultCode } = useLocales();
  const locale = t.localized ? params.get("locale") ?? defaultCode : defaultCode;
  return <CreateScreen key={`${t.key}|${locale}`} t={t} locale={locale} />;
}

/** A locale version that doesn't exist yet, of a document that does (chunk 07). */
type Translating = { documentId: string; versions: readonly ContentRow[] };

/**
 * Chunk 03: the edit form inside the related-entry dialog (relation-field.md "RelatedEntryDialog",
 * Q4): the same form and Save, without the page's header, side panels and route guard. The
 * dialog asks before closing over unsaved changes (`onDirtyChange`); `readOnly` when it was
 * opened from a Published tab; `actions` sit beside its Save ("Open full page").
 */
export type Embedded = {
  readOnly?: boolean; onDirtyChange: (dirty: boolean) => void; actions?: ReactNode;
  /**
   * Chunk 11: the form beside the site on the preview page. The page's header has the title, the
   * status and the Draft | Published tabs (`status`, `onStatus`); Publish joins Save here, and
   * `onSaved` tells the page to load the site again.
   */
  preview?: { status: PreviewStatus; onStatus: (s: PreviewStatus) => void; onSaved: () => void };
};

/** The page's route guard isn't used inside the dialog: react-router keeps one blocker at a time. */
const NO_GUARD = { blocker: { state: "unblocked", reset: undefined, proceed: undefined, location: undefined } as Blocker, allowNext: () => undefined };

export const EditScreen = observer(({ t, documentId, locale, embedded }: { t: ContentType; documentId: string | null; locale: string; embedded?: Embedded }) => {
  const db = useDb();
  const { name } = useLocales();
  // Every locale version of the document (its draft or only row) in one live read: the open
  // locale's row, the locale switcher's statuses, and what "Create … locale" and "Fill in from"
  // offer (chunk 07). A single type's rows all share its one document.
  const where: Record<string, unknown> = { is_list_row: true };
  if (documentId) where.document_id = documentId;
  const { items, loadState, error } = useCollection<ContentRow>(entityOf(db, t.entity).where(where));
  const model = t.localized ? items.find((r) => r.locale === locale) : items[0];
  // The last row seen, so a deleted entry stays readable under its banner.
  const last = useRef<ContentRow | null>(null);
  if (model) last.current = model;

  const frame = (c: ReactNode) => (embedded ? c : <Frame>{c}</Frame>);
  if (error) return frame(<p role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-2 text-red-700">{error}</p>);
  if (!model && !last.current) {
    if (loadState !== "complete" && loadState !== "partial") return frame(<EditSkeleton />);
    if (embedded) {
      return (
        <p role="status" className="text-neutral-600">
          {t.localized && items.length > 0 ? `This entry has no ${name(locale)} version yet.` : "This entry doesn't exist, or you may not see it."}
        </p>
      );
    }
    // Another locale has it: this locale's create screen (create_translation).
    if (t.localized && items.length > 0) {
      return <CreateScreen t={t} locale={locale} translating={{ documentId: String(items[0]!.document_id), versions: items }} />;
    }
    if (t.kind === "single") return <CreateScreen t={t} locale={locale} />;
    return <Missing t={t} locale={locale} />;
  }
  return <ExistingEditor t={t} model={(model ?? last.current)!} deleted={!model} locale={locale} versions={items} embedded={embedded} />;
});

function Frame({ children }: { children: ReactNode }) {
  return <div className="px-10 py-8">{children}</div>;
}

export function EditSkeleton() {
  return (
    <div aria-label="Loading" className="flex flex-col gap-4">
      <div className="h-8 w-1/3 animate-pulse rounded bg-neutral-150" />
      <div className="h-64 animate-pulse rounded-md bg-neutral-0 shadow-sm" />
    </div>
  );
}

/** No row of the document reaches this person: another person's (an author's view), deleted,
 *  or a wrong link. One message for all (chunk 09, Q8): it doesn't reveal what exists. */
function Missing({ t, locale }: { t: ContentType; locale: string }) {
  const [params] = useSearchParams();
  return <NoPermissions kind="notFound" backTo={listPath(t, locale, params.get("list"))} />;
}

/**
 * Chunk 03: the tail of a fill's toast when related entries were left out because they have no
 * version in the new locale ("; 2 related entries have no French (fr) version and were left out").
 */
function droppedText(n: number | undefined, localeName: string): string {
  if (!n) return "";
  return `; ${n} related ${n === 1 ? "entry has" : "entries have"} no ${localeName} version and ${n === 1 ? "was" : "were"} left out`;
}

/**
 * Why this person's form is read-only (chunk 09): plain words from their roles, the same
 * reasons the server gives. Spec: notes/hiding-actions-and-403.md ("Edit").
 */
function readOnlyReason(p: Person | null, localeName: (c: string) => string): string {
  const langs = (p?.locales ?? []).map(localeName).join(", ");
  if (has(p, "translator") && !has(p, "author") && !has(p, "editor") && !has(p, "super_admin")) {
    return langs ? `You may change only your languages: ${langs}` : "You have no languages assigned; ask an administrator";
  }
  if (has(p, "reviewer") && !has(p, "author") && !has(p, "editor") && !has(p, "super_admin")) {
    return "Reviewers publish entries; they don't change them";
  }
  if (has(p, "author") && has(p, "translator")) return "You may only change your own entries, or entries in your languages";
  if (has(p, "author")) return "You may only change your own entries";
  if (has(p, "editor") && langs) return `You may change only your languages: ${langs}`;
  return "You may not change this entry";
}

/* ---------------------------------------------------------------- editing an entry */

const ExistingEditor = observer(({ t, model, deleted, locale, versions, embedded }: {
  t: ContentType; model: ContentRow; deleted: boolean; locale: string; versions: readonly ContentRow[]; embedded?: Embedded;
}) => {
  const db = useDb();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const list = params.get("list");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const servo = useServo(model as any) as any;
  const { rules, error: rulesError } = useFieldRules(t.key);
  // The entry's own columns the form writes: its fields, and its to-one relations' columns.
  const names = [...editableNames(t), ...toOneColumns(rules)];
  const documentId = String(model.document_id ?? "");
  // Chunk 03: the staged changes of the relations stored on other entries (product.plans).
  const relations = useMemo(() => new RelationDraft(), []);
  useRelations(relations);
  // The component rows' form state (chunk 04): edited beside the entry's draft, saved after it.
  const draft = useMemo(() => new ComponentDraft(cachedRules), []);
  useDraftVersion(draft);
  const nav = (location.state ?? null) as NavState;
  // Translations (chunk 07): a pending "Fill in from another locale", its source's trees shown
  // read-only until Save, and the Publish / Unpublish Multiple Locales dialogs.
  const { name, defaultCode } = useLocales();
  const person = usePerson();
  const [fill, setFill] = useState<PendingFill | null>(null);
  const [fillOpen, setFillOpen] = useState(false);
  const [bulk, setBulk] = useState<"publish" | "unpublish" | null>(null);
  const sourceDraft = useMemo(() => new ComponentDraft(cachedRules), [fill?.sourceId]); // eslint-disable-line react-hooks/exhaustive-deps
  const others = versions.filter((v) => v.locale !== locale);
  const ownWrite = useRef(false);

  const snap =() => ({ updated_at: model.updated_at, values: Object.fromEntries(names.map((n) => [n, model[n] ?? null])) });
  const [base, setBase] = useState(snap);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [quiet, setQuiet] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<DeleteRequest | null>(null);
  // Chunk 14: the Add to release dialog.
  const [addingToRelease, setAddingToRelease] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState<(() => void) | null>(null);
  const [help, setHelp] = useState(false);
  const deletedByMe = useRef(false);
  // Draft & publish (chunk 06): the Draft | Published tab, Publish's progress and the ⋯ menu's
  // Unpublish / Discard changes dialogs.
  const [ownTab, setOwnTab] = useState<"draft" | "published">("draft");
  const preview = embedded?.preview;
  const tab = preview?.status ?? ownTab;
  const setTab = preview?.onStatus ?? setOwnTab;
  const [publishing, setPublishing] = useState(false);
  const [dialog, setDialog] = useState<"unpublish" | "discard" | null>(null);
  const [dialogPending, setDialogPending] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  // Once the row is deleted its record empties; the form keeps showing the last values seen
  // (the user's own unsaved ones included), read-only, so the text can still be copied.
  const frozen = useRef<Record<string, unknown>>({});
  if (!deleted) {
    const info = ["status", "created_at", "updated_at", "content_updated_at", "published_at", "published_version_at", "published_by_name", "created_by.name", "updated_by.name"];
    frozen.current = {
      ...Object.fromEntries(info.map((n) => [n, model[n]])),
      ...Object.fromEntries([...names, t.titleColumn].map((n) => [n, servo[n]])),
    };
  }
  const val = (n: string) => (deleted ? frozen.current[n] : servo[n]);
  const row = (n: string) => (deleted ? frozen.current[n] : model[n]);

  const dirty = (Boolean(servo.$isDirty) || draft.isDirty || relations.isDirty || fill !== null) && !deleted;
  // Inside the related-entry dialog the dialog asks before closing instead (`embedded`, fixed for
  // the editor's lifetime, so the hook order never changes).
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { blocker, allowNext } = embedded ? NO_GUARD : useUnsavedGuard(dirty);
  useLeaveWarning(dirty && Boolean(embedded));
  const onDirtyChange = embedded?.onDirtyChange;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  const scope = useRef<HTMLDivElement>(null);
  const who = String(model["updated_by.name"] ?? "") || "Someone";

  // Someone else's save: the row's updated_at moved and it wasn't ours.
  const external = !deleted && !saving.current && model.updated_at !== base.updated_at;
  const theirFields = external ? names.filter((n) => !same(model[n], base.values[n])) : [];
  const clashes = theirFields.filter((n) => servo.$dirty(n));
  useEffect(() => {
    if (!external || dirty) return;
    // Our own filled-in save (an action, not the record) arrives like anyone's: no notice.
    if (ownWrite.current) { ownWrite.current = false; setBase(snap()); return; }
    // A clean form simply shows their values; a quiet line says who.
    setBase(snap());
    setQuiet(who);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [external, dirty, model.updated_at]);
  useEffect(() => {
    if (!quiet) return;
    const h = setTimeout(() => setQuiet(null), 4000);
    return () => clearTimeout(h);
  }, [quiet]);

  let banner: ElsewhereState | null = null;
  if (deleted && !deletedByMe.current) banner = { kind: "deleted", who: "Someone" };
  else if (external && dirty) banner = { kind: "merged", who, clashes: clashes.map((n) => rules?.find((r) => r.name === n)?.label ?? n) };
  else if (quiet) banner = { kind: "quiet", who: quiet };

  // Save: the entry's own fields (one write of its changed fields), then the component rows
  // (inserts, patches, deletes; componentDraft.ts). What the hooks would refuse inside a
  // component is checked first, so nothing is written while one is invalid. True when all of it
  // was written (Publish goes on only then).
  async function save(): Promise<boolean> {
    if (fill && !deleted && !saving.current) return saveFilled(fill);
    const entryDirty = Boolean(servo.$isDirty);
    const compDirty = draft.isDirty;
    const relDirty = relations.isDirty;
    if (deleted || saving.current || (!entryDirty && !compDirty && !relDirty)) return !deleted && !saving.current;
    if (compDirty && draft.check(t.draftAndPublish) > 0) { showToast(VALIDATION_TOAST, "error"); return false; }
    saving.current = true;
    setBusy(true);
    try {
      if (entryDirty) {
        const res = await servo.$flash();
        if (!res.ok) {
          const fe = entryErrors(res.error, rules);
          setErrors(fe);
          showToast(Object.keys(fe).length ? VALIDATION_TOAST : refusalText(res.error.message), "error");
          return false;
        }
        setBase(snap());
        setErrors({});
      }
      if (compDirty) {
        const out = await draft.save(String(model.id), apiWriter(db));
        if (!out.ok) { showToast(componentToast(out), "error"); return false; }
      }
      if (relDirty) {
        const refused = await saveRelations(relations, rules, documentId, apiWriter(db));
        if (refused !== null) { showToast(refusalText(refused), "error"); return false; }
      }
      showToast("Saved document");
      preview?.onSaved();
      // Chunk 13: a history version of what was saved, without waiting (best effort).
      recordVersion(db, t.key, documentId, t.localized ? locale : null);
      return true;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  /* ---------- fill in from another locale (agents/chunks/07-translations/notes/create-and-fill.md) ---------- */

  // The form takes the source's draft fields (dirty, not saved); its trees show as a pending
  // copy. The slug field checks itself against this locale as usual.
  function startFill(code: string) {
    const src = versions.find((v) => v.locale === code);
    setFillOpen(false);
    if (!src) return;
    for (const n of names) servo[n] = src[n] ?? null;
    draft.revert();
    setErrors({});
    setFill({ from: code, filledAt: new Date().toISOString(), sourceId: String(src.id) });
  }

  function undoFill() {
    servo.$revert();
    setFill(null);
  }

  // Save with a fill pending: one save_filled_translation run writes the fields and copies the
  // source's trees on the server, all or nothing.
  async function saveFilled(f: PendingFill): Promise<boolean> {
    saving.current = true;
    setBusy(true);
    try {
      const values = Object.fromEntries(names.map((n) => [n, servo[n] ?? null]));
      const o = await db.run.save_filled_translation.start({
        type: t.key, document_id: documentId, locale, from_locale: f.from, filled_at: f.filledAt, values,
      }).done;
      if (!o.ok) {
        const fe = entryErrors(o.error, rules);
        setErrors(fe);
        showToast(Object.keys(fe).length ? VALIDATION_TOAST : refusalText(o.error.message), "error");
        return false;
      }
      ownWrite.current = true;
      servo.$revert();
      draft.revert();
      setFill(null);
      setErrors({});
      const r = o.value as { source_changed: boolean; dropped_links?: number };
      showToast((r.source_changed ? `${name(f.from)} changed after you filled in; the latest version was copied` : "Saved document") + droppedText(r.dropped_links, name(locale)));
      return true;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function markTranslated() {
    const o = await db.run.mark_translated.start({ type: t.key, document_id: documentId, locale }).done;
    showToast(o.ok ? "Marked as translated" : refusalText(o.error.message), o.ok ? undefined : "error");
  }

  function leave(go: () => void) {
    if (dirty) setConfirmLeave(() => go);
    else go();
  }

  async function duplicate() {
    const outcome = await db.run.clone_entry.start({ type: t.key, document_id: documentId, ...(t.localized ? { locale } : {}) }).done;
    if (!outcome.ok) { showToast(refusalText(outcome.error.message), "error"); return; }
    const r = outcome.value as { document_id: string; renamed?: Record<string, string> };
    allowNext();
    showToast("Duplicated");
    navigate(editPath(t, r.document_id, locale, list ?? undefined), {
      state: { renamed: r.renamed ?? {}, from: Object.fromEntries(Object.keys(r.renamed ?? {}).map((k) => [k, String(model[k] ?? "")])) },
    });
  }

  /* ---------- draft & publish (agents/chunks/06-draft-publish/notes/web.md) ---------- */
  const status = String(row("status") ?? "");
  const hasPublished = status === "published" || status === "modified";
  // Chunk 09: what this person may do with this record, from the server (record_actions). While
  // it loads nothing is hidden and the form stays editable; the server decides every write.
  const acts = useRecordActionsOf(t.key, String(model.id));
  const may = (a: RecordAction) => acts === null || acts.includes(a);
  const canPublish = may("publish_entries");
  // Chunk 03: the related-entry dialog opened from a Published tab is read-only too.
  const canEdit = may("save_entry") && !embedded?.readOnly;
  const readOnlyWhy = !canEdit && !deleted
    ? embedded?.readOnly ? "Opened from the published version: read-only" : readOnlyReason(person, name)
    : null;
  const localeArg = t.localized ? { locale } : {};
  // Publish: Draft tab, a role that may publish, and something to publish (a draft, changes, or
  // an unsaved form, which Save writes first).
  // Hidden when none of this person's roles may publish it (chunk 09); disabled for the record's
  // state, as 06 built it.
  // Review workflows (chunk 12): the type's workflow, this entry's stage and what this person
  // may do with it (review_options, asked again when the stage or assignee changes). Publish is
  // disabled until the required stage, with the reason (ours; the server refuses regardless).
  const reviewType = useReviewTypes()[t.key];
  const stagesByWorkflow = useStages();
  const reviewEntry = reviewType && !deleted && (!embedded || preview) ? { type: t.key, document_id: documentId, ...(t.localized ? { locale } : {}) } : null;
  const review = useReviewOptions(reviewEntry, `${String(model.review_stage_id ?? "")}|${String(model.assignee_id ?? "")}`);
  const needsStage = review.opts && review.opts.has_workflow && !review.opts.ready_to_publish ? review.opts.required_stage_name ?? null : null;
  const publishState: PublishState | undefined = t.draftAndPublish && canPublish ? {
    busy: publishing,
    disabled: deleted || tab !== "draft" || (!dirty && status === "published") || needsStage !== null,
    reason: tab !== "draft" ? "Switch to the draft to publish" : !dirty && status === "published" ? "Already published"
      : needsStage !== null ? `Move this entry to "${needsStage}" to publish it` : undefined,
    onPublish: () => { void publish(); },
  } : undefined;

  // Chunk 03: before publishing, how many related entries have no published version; above 0 the
  // warning asks first (consistency.md "Publish"). A failed count doesn't stop the publish.
  const [draftRelations, setDraftRelations] = useState<number | null>(null);
  async function publish() {
    if (!publishState || publishState.disabled || publishing || saving.current) return;
    setPublishing(true);
    try {
      if (dirty && !(await save())) return;
      const c = await db.run.count_draft_relations.start({ type: t.key, document_ids: [documentId], ...localeArg }).done;
      const n = c.ok ? Number((c.value as { count?: number } | undefined)?.count ?? 0) : 0;
      if (n > 0) { setDraftRelations(n); return; }
      await publishNow();
    } finally {
      setPublishing(false);
    }
  }

  async function publishNow() {
    setPublishing(true);
    try {
      const o = await db.run.publish_entries.start({ type: t.key, document_ids: [documentId], ...localeArg }).done;
      if (!o.ok) {
        // A field's refusal goes under the field; a component's under its component field.
        const fe = entryErrors(o.error, rules);
        setErrors(fe);
        const inComponents = Object.keys(fe).length === 0 && draft.check(false) > 0;
        showToast(Object.keys(fe).length || inComponents ? VALIDATION_TOAST : refusalText(o.error.message), "error");
        return;
      }
      showToast("Published document");
      preview?.onSaved();
    } finally {
      setPublishing(false);
    }
  }

  // Unpublish: a Published entry goes at once; a Modified one asks Keep draft / Replace draft.
  async function unpublish(replaceDraft: boolean) {
    setDialogPending(true);
    setDialogError(null);
    if (replaceDraft) { servo.$revert(); draft.revert(); relations.revert(); }
    const o = await db.run.unpublish_entries.start({ type: t.key, document_ids: [documentId], ...localeArg, ...(replaceDraft ? { replace_draft: true } : {}) }).done;
    setDialogPending(false);
    if (!o.ok) {
      if (dialog) setDialogError(refusalText(o.error.message));
      else showToast(refusalText(o.error.message), "error");
      return;
    }
    setDialog(null);
    setTab("draft");
    showToast("Unpublished document");
  }

  async function discard() {
    setDialogPending(true);
    setDialogError(null);
    servo.$revert();
    draft.revert();
    relations.revert();
    const o = await db.run.discard_draft.start({ type: t.key, document_id: documentId, ...localeArg }).done;
    setDialogPending(false);
    if (!o.ok) { setDialogError(refusalText(o.error.message)); return; }
    setDialog(null);
    setErrors({});
    showToast("Changes discarded");
  }

  useEditShortcuts(
    embedded ? {
      save: () => { if (canEdit && tab === "draft") void save(); },
      ...(preview ? { publish: () => { void publish(); } } : {}),
    }
      : { save: () => { void save(); }, publish: () => { void publish(); }, help: () => setHelp(true) },
    embedded && !preview ? scope : undefined,
  );

  const set = (name: string, v: unknown) => {
    servo[name] = v;
    if (errors[name]) setErrors((e) => { const { [name]: _, ...rest } = e; return rest; });
  };

  // A to-one relation writes its column; its refusal shows under the field (its name).
  const setRelation = (rule: RelationRule, column: string, v: string | null) => {
    servo[column] = v;
    if (errors[rule.name]) setErrors((e) => { const { [rule.name]: _, ...rest } = e; return rest; });
  };

  const title = t.kind === "single" ? t.displayName : String(val(t.titleColumn) ?? "") || "Untitled";

  // When it was published: D&P types read their published row's date with the draft row
  // (`published_version_at`), so no second query; the others' only row is the published one.
  const publishedAt = (row(t.draftAndPublish ? "published_version_at" : "published_at") as string | null) ?? null;

  const renderField = (rule: FieldRule) => {
    // Chunk 03: a list stored here (article.categories) is copied with the trees on a fill.
    if (fill && isStoringListRule(rule)) {
      return (
        <PendingCopy from={name(fill.from)} onUndo={undoFill}>
          <StoringRelationField rule={rule} entry={{ locale: t.localized ? fill.from : null, model: null }} draft={sourceDraft} parentId={fill.sourceId} readOnly />
        </PendingCopy>
      );
    }
    if (fill && (isComponentRule(rule) || isZoneRule(rule) || isMediaListRule(rule))) {
      return (
        <PendingCopy from={name(fill.from)} onUndo={undoFill}>
          <ComponentsProvider draft={sourceDraft} readOnly locale={t.localized ? fill.from : null}>
            {isComponentRule(rule)
              ? <ComponentArea rule={rule} parentKey={ROOT} parentId={fill.sourceId} />
              : isMediaListRule(rule) ? <MediaListArea rule={rule} parentKey={ROOT} parentId={fill.sourceId} />
                : <DynamicZoneField rule={rule} parentKey={ROOT} parentId={fill.sourceId} />}
          </ComponentsProvider>
        </PendingCopy>
      );
    }
    if (isComponentRule(rule)) return <ComponentArea rule={rule} parentKey={ROOT} parentId={String(model.id)} />;
    if (isMediaListRule(rule)) return <MediaListArea rule={rule} parentKey={ROOT} parentId={String(model.id)} />;
    if (isZoneRule(rule)) return <DynamicZoneField rule={rule} parentKey={ROOT} parentId={String(model.id)} />;
    if (isRelationRule(rule)) {
      const column = isToOneRule(rule) ? rule.column : null;
      return (
        <RelationField
          rule={rule}
          entry={{ locale: t.localized ? locale : null, model: deleted ? null : model }}
          relations={relations}
          draft={draft}
          parentId={String(model.id)}
          readOnly={deleted || !canEdit}
          value={column ? val(column) : undefined}
          onChange={column ? (v) => setRelation(rule, column, v) : undefined}
          error={errors[rule.name]}
        />
      );
    }
    const theirs = theirFields.includes(rule.name) && clashes.includes(rule.name);
    const renamedTo = nav?.renamed?.[rule.name];
    const notice = (
      <>
        {renamedTo && same(servo[rule.name], renamedTo) && (
          <span className="mt-1 block text-neutral-600">{rule.label} changed from {nav?.from?.[rule.name] || "?"} to {renamedTo}</span>
        )}
        {theirs && (
          <ClashNotice who={who} theirs={String(model[rule.name] ?? "")} onUseTheirs={() => servo.$revert(rule.name)} />
        )}
      </>
    );
    return (
      <FieldFor
        rule={rule}
        value={val(rule.name)}
        onChange={(v) => set(rule.name, v)}
        error={errors[rule.name]}
        notice={notice}
        disabled={deleted || !canEdit}
        uid={rule.kind === "uid" ? {
          loadedValue: (base.values[rule.name] as string | null) ?? null,
          regenerate: async () => {
            const target = rule.target ? { [rule.target]: servo[rule.target] ?? "" } : {};
            const o = await db.run.generate_uid.start({ type: t.key, field: rule.name, values: target, document_id: documentId, ...(t.localized ? { locale } : {}) }).done;
            if (!o.ok) { showToast(refusalText(o.error.message), "error"); return undefined; }
            return (o.value as { value: string }).value;
          },
          check: async (value) => {
            const o = await db.run.check_uid.start({ type: t.key, field: rule.name, value, document_id: documentId, ...(t.localized ? { locale } : {}) }).done;
            return o.ok ? (o.value as { available: boolean }).available : undefined;
          },
        } : undefined}
      />
    );
  };

  // The form with its Draft | Published tabs: the page's main card, or the dialog's body.
  const formCard = (
    <div className="min-w-0 rounded-md bg-neutral-0 shadow-sm">
      {t.draftAndPublish && !preview && (
        <div className="px-6 pt-2">
          <EditTabs value={tab} onChange={setTab} published={hasPublished && !deleted} />
        </div>
      )}
      <div className="p-6">
        {!rules ? <EditSkeleton /> : tab === "published" && hasPublished ? (
          <PublishedVersion t={t} documentId={documentId} locale={locale} rules={rules} />
        ) : (
          <ComponentsProvider draft={draft} readOnly={deleted || !canEdit} locale={t.localized ? locale : null}>
            <FormGrid t={t} rules={rules} render={renderField} />
          </ComponentsProvider>
        )}
      </div>
    </div>
  );

  const relationsDialog = draftRelations !== null && (
    <DraftRelationsDialog
      count={draftRelations}
      pending={publishing}
      error={null}
      onCancel={() => setDraftRelations(null)}
      onConfirm={() => { setDraftRelations(null); void publishNow(); }}
    />
  );

  // Chunk 03: inside the related-entry dialog: the entry's title and status, its own Save (and
  // the dialog's "Open full page"), then the same form. Publishing and the page's other tools
  // stay on the full page.
  if (embedded) {
    return (
      <RelatedEntries>
        <div ref={scope} data-embedded-editor={preview ? undefined : true} className="@container flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              {!preview && <h3 className="truncate text-xl font-semibold text-neutral-800" title={title}>{title}</h3>}
              {!preview && t.draftAndPublish && <div className="mt-1"><StatusBadge status={row("status")} /></div>}
              {preview && needsStage !== null && canPublish && tab === "draft" && (
                <p className="text-sm text-neutral-600">Publishing needs the "{needsStage}" stage</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {embedded.actions}
              {canEdit && !deleted && (
                <Tip label="Save this entry">
                  <button type="button" onClick={() => { void save(); }} disabled={!dirty || tab !== "draft" || busy}
                    className={`rounded px-4 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
                      preview && publishState ? "border border-primary-200 bg-primary-100 text-primary-600 hover:border-primary-500" : "bg-primary-600 text-white hover:bg-primary-700"
                    }`}>
                    {busy ? "Saving…" : "Save"}
                  </button>
                </Tip>
              )}
              {preview && publishState && (
                <Tip label={(publishState.disabled && publishState.reason) || "Publish this entry"}>
                  <span>
                    <button type="button" onClick={publishState.onPublish} disabled={publishState.disabled || publishState.busy || busy}
                      className="rounded bg-primary-600 px-4 py-1.5 font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50">
                      {publishState.busy ? "Publishing…" : "Publish"}
                    </button>
                  </span>
                </Tip>
              )}
            </div>
          </div>
          {banner && <ChangedElsewhereBanner state={banner} onDismiss={() => setBase(snap())} />}
          {rulesError && <p role="alert" className="text-red-700">{rulesError}</p>}
          {readOnlyWhy && (
            <p role="status" className="flex items-center gap-2 rounded border border-neutral-200 bg-neutral-0 px-4 py-2 text-neutral-800">
              <Lock size={14} className="shrink-0 text-neutral-500" /> {readOnlyWhy}
            </p>
          )}
          {formCard}
        </div>
        {relationsDialog}
      </RelatedEntries>
    );
  }

  return (
    <RelatedEntries>
    <div className="@container px-10 py-8">
      <button
        type="button"
        onClick={() => navigate(t.kind === "single" ? "/content-manager" : listPath(t, locale, list))}
        className="mb-3 flex items-center gap-1 text-sm font-semibold text-primary-600 hover:underline"
      >
        <ArrowLeft size={14} /> Back
      </button>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-[2rem] leading-tight font-semibold text-neutral-800" title={title}>{title}</h1>
          {t.draftAndPublish && <div className="mt-2"><StatusBadge status={row("status")} /></div>}
        </div>
        <div className="flex items-center gap-2">
          {t.kind === "collection" && !deleted && (
            <EntryNav
              t={t}
              documentId={documentId}
              locale={locale}
              onGo={(doc, pos) => navigate(editPath(t, doc, locale, list ?? undefined, pos))}
            />
          )}
          {t.localized && !deleted && locale !== defaultCode && (
            <Tip label="Compare with the source, field by field">
              <button
                type="button"
                onClick={() => leave(() => navigate(translatePath(t, documentId, locale)))}
                className="flex items-center gap-1.5 rounded border border-neutral-200 bg-neutral-0 px-3 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500"
              >
                <Columns2 size={14} /> Translate side by side
              </button>
            </Tip>
          )}
          {t.localized && !deleted && tab === "draft" && canEdit && (
            <FillButton disabled={others.length === 0} onClick={() => setFillOpen(true)} />
          )}
          {t.localized && (
            <EditLocaleSwitcher
              t={t}
              documentId={documentId}
              locale={locale}
              versions={versions}
              onPick={(code) => leave(() => navigate(editPath(t, documentId, code, list ?? undefined)))}
            />
          )}
          <HeaderMenu
            t={t}
            locale={locale}
            localeName={name(locale)}
            onMarkTranslated={t.localized && locale !== defaultCode && !deleted && canEdit ? () => { void markTranslated(); } : undefined}
            onDuplicate={may("clone_entry") ? () => leave(() => { void duplicate(); }) : undefined}
            onCopyId={() => { void navigator.clipboard?.writeText(documentId); showToast("Copied document ID"); }}
            onHistory={deleted ? undefined : () => leave(() => navigate(historyPath(t, documentId, locale)))}
            onDelete={may("delete_entries") ? (allLocales) => setDeleting({ documentIds: [documentId], allLocales, title }) : undefined}
            onAddToRelease={t.draftAndPublish && !deleted && mayPublishIn(person, t.localized ? locale : null) ? () => setAddingToRelease(true) : undefined}
            publish={t.draftAndPublish && !deleted && (canPublish || may("discard_draft")) ? {
              canUnpublish: canPublish && hasPublished,
              showUnpublish: canPublish,
              canDiscard: status === "modified" && may("discard_draft"),
              showDiscard: may("discard_draft"),
              onUnpublish: () => { if (status === "modified") { setDialogError(null); setDialog("unpublish"); } else void unpublish(false); },
              onDiscard: () => { setDialogError(null); setDialog("discard"); },
            } : undefined}
          />
        </div>
      </div>

      {banner && (
        <div className="mt-4">
          <ChangedElsewhereBanner
            state={banner}
            onDismiss={() => setBase(snap())}
            onBack={() => navigate(listPath(t, locale, list))}
          />
        </div>
      )}
      {rulesError && <p role="alert" className="mt-4 text-red-700">{rulesError}</p>}
      {readOnlyWhy && (
        <p role="status" className="mt-4 flex items-center gap-2 rounded border border-neutral-200 bg-neutral-100 px-4 py-2 text-neutral-800">
          <Lock size={14} className="shrink-0 text-neutral-500" /> {readOnlyWhy}
        </p>
      )}

      <div className="mt-6 grid gap-6 @5xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="grid content-start gap-4 @xl:grid-cols-2 @5xl:sticky @5xl:top-4 @5xl:order-2 @5xl:grid-cols-1 @5xl:self-start">
          <EntryPanel draftAndPublish={t.draftAndPublish} canSave={dirty && tab === "draft" && canEdit} saving={busy} onSave={() => { void save(); }} publish={publishState}>
            {t.draftAndPublish && t.localized && !deleted && canPublish && (
              <div className="mt-2 flex flex-col gap-2 border-t border-neutral-150 pt-2">
                <Tip label={tab !== "draft" ? "Switch to the draft" : "Publish several locales of this entry at once"}>
                  <span>
                    <button type="button" disabled={tab !== "draft"} onClick={() => setBulk("publish")}
                      className="flex w-full items-center justify-center gap-2 rounded border border-neutral-200 bg-neutral-0 px-4 py-2 font-semibold text-neutral-800 hover:border-neutral-500 disabled:cursor-not-allowed disabled:opacity-50">
                      <ListChecks size={14} /> Publish Multiple Locales
                    </button>
                  </span>
                </Tip>
                <Tip label={tab !== "draft" ? "Switch to the draft" : "Unpublish several locales of this entry at once"}>
                  <span>
                    <button type="button" disabled={tab !== "draft"} onClick={() => setBulk("unpublish")}
                      className="flex w-full items-center justify-center gap-2 rounded border border-red-200 bg-neutral-0 px-4 py-2 font-semibold text-red-600 hover:border-red-500 disabled:cursor-not-allowed disabled:opacity-50">
                      <EyeOff size={14} /> Unpublish Multiple Locales
                    </button>
                  </span>
                </Tip>
              </div>
            )}
            {needsStage !== null && canPublish && tab === "draft" && (
              <p className="mt-2 text-sm text-neutral-600">Publishing needs the "{needsStage}" stage</p>
            )}
          </EntryPanel>
          {reviewType && tab === "draft" && !deleted && (
            <ReviewPanel entry={reviewEntry} opts={review.opts} error={review.error}
              stages={stagesByWorkflow[reviewType.workflowId] ?? []} onChanged={review.reload} />
          )}
          {!deleted && (
            <PreviewPanel t={t} documentId={documentId} locale={locale} stamp={String(model.slug ?? "")} dirty={dirty}
              onOpen={() => navigate(previewPath(t, documentId, locale, "draft", list))} />
          )}
          <InformationPanel
            createdAt={row("created_at") as string}
            createdBy={row("created_by.name") as string | null}
            updatedAt={row(t.draftAndPublish ? "content_updated_at" : "updated_at") as string}
            updatedBy={row("updated_by.name") as string | null}
            publishedAt={publishedAt}
            publishedBy={t.draftAndPublish ? (row("published_by_name") as string | null) : null}
            documentId={documentId}
          />
          {/* Chunk 14: the planned releases this entry is in (authors read-only, Q1). */}
          {t.draftAndPublish && !deleted && (
            <ReleasesPanel type={t.key} documentId={documentId} locale={t.localized ? locale : null}
              canManage={mayPublishIn(person, t.localized ? locale : null)}
              watch={`${String(row(t.draftAndPublish ? "content_updated_at" : "updated_at") ?? "")}|${String(model.review_stage_id ?? "")}`} />
          )}
        </div>
        {formCard}
      </div>

      <UnsavedDialog
        open={blocker.state === "blocked" || confirmLeave !== null}
        onCancel={() => { if (blocker.state === "blocked") blocker.reset(); setConfirmLeave(null); }}
        onConfirm={() => {
          servo.$revert();
          draft.revert();
          relations.revert();
          setFill(null);
          if (blocker.state === "blocked") blocker.proceed();
          const go = confirmLeave;
          setConfirmLeave(null);
          go?.();
        }}
      />
      <ShortcutsSheet open={help} onClose={() => setHelp(false)} />
      {fillOpen && (
        <FillDialog options={others.map((v) => ({ value: String(v.locale), label: name(String(v.locale)) }))} onCancel={() => setFillOpen(false)} onFill={startFill} />
      )}
      {bulk && (
        <BulkLocaleDialog t={t} documentId={documentId} current={locale} versions={versions} mode={bulk} onClose={() => setBulk(null)} />
      )}
      {dialog === "unpublish" && (
        <UnpublishDialog pending={dialogPending} error={dialogError} onCancel={() => setDialog(null)} onConfirm={(r) => { void unpublish(r); }} />
      )}
      {dialog === "discard" && (
        <DiscardDialog pending={dialogPending} error={dialogError} onCancel={() => setDialog(null)} onConfirm={() => { void discard(); }} />
      )}
      {relationsDialog}
      {addingToRelease && (
        <AddToReleaseDialog type={t.key} locale={t.localized ? locale : null} documentIds={[documentId]} onClose={() => setAddingToRelease(false)} />
      )}
      {deleting && (
        <DeleteDialog
          t={t}
          locale={locale}
          request={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(_n, unlinked) => {
            deletedByMe.current = true;
            setDeleting(null);
            allowNext();
            showToast(deletedText("Deleted document", unlinked));
            navigate(t.kind === "single" ? "/content-manager" : listPath(t, locale, list));
          }}
        />
      )}
    </div>
    </RelatedEntries>
  );
});

/* ---------------------------------------------------------------- the related-entry dialog */

/**
 * Chunk 03 (relation-field.md "RelatedEntryDialog", Q4): the relation fields below open their
 * related entries here, one at a time, in the "Edit a relation" dialog, and the pickers'
 * "Create a relation" (Q5) creates new ones in the "Create a relation" dialog.
 */
function RelatedEntries({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<RelatedTarget | null>(null);
  const [creating, setCreating] = useState<CreateRequest | null>(null);
  const value = useMemo(() => ({
    open: (t: RelatedTarget) => setTarget(t),
    create: (r: CreateRequest) => setCreating(r),
  }), []);
  return (
    <RelatedEntryContext.Provider value={value}>
      {children}
      {target && (
        <RelatedEntryDialog key={`${target.type}|${target.documentId}|${target.locale ?? ""}`} target={target} onClose={() => setTarget(null)} />
      )}
      {creating && <RelatedCreateDialog request={creating} onClose={() => setCreating(null)} />}
    </RelatedEntryContext.Provider>
  );
}

/**
 * "Create a relation" (Q5): the target type's create form, in the source entry's locale, its
 * title filled with the picker's search text. Its Save creates the entry at once (create_entry,
 * Strapi too: a new entry is its own document); the dialog then closes and hands the new row to
 * the picker, which stages it like a picked one until the outer form's Save. Cancel creates
 * nothing; a refused create shows its message in the dialog.
 */
function RelatedCreateDialog({ request, onClose }: { request: CreateRequest; onClose: () => void }) {
  const db = useDb();
  const { defaultCode } = useLocales();
  const t = findType(request.type);
  const locale = t?.localized ? request.locale ?? defaultCode : defaultCode;
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState<(() => void) | null>(null);
  const leave = (go: () => void) => (dirty ? setAsking(() => go) : go());
  const created = async (r: { id: number | string; document_id?: string }) => {
    const model = (await entityOf(db, request.entity).ref(String(r.id)).load()) as ContentRow | undefined;
    if (model) {
      const title = model[request.titleColumn];
      request.onCreated({
        id: String(model.id), documentId: String(model.document_id ?? r.document_id ?? ""),
        title: title === null || title === undefined || String(title) === "" ? "Untitled" : String(title),
        status: model.status, model,
      });
    } else {
      showToast("Created the entry, but it couldn't be added here; pick it from the list", "error");
    }
    onClose();
  };
  return (
    <>
      <Dialog.Root open onOpenChange={(d) => { if (!d.open) leave(onClose); }}>
        <Portal>
          <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
          <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <Dialog.Content className="flex max-h-[calc(100vh-2rem)] w-[60rem] max-w-full flex-col rounded-md bg-neutral-100 shadow-xl">
              <div className="flex items-center justify-between rounded-t-md border-b border-neutral-150 bg-neutral-0 px-6 py-4">
                <Dialog.Title className="font-semibold text-neutral-800">Create a relation</Dialog.Title>
                <button type="button" aria-label="Close" onClick={() => leave(onClose)} className="rounded p-1 text-neutral-500 hover:bg-neutral-100"><X size={16} /></button>
              </div>
              <div className="min-h-0 overflow-y-auto px-6 py-5">
                {t && t.kind === "collection" ? (
                  <CreateScreen
                    t={t}
                    locale={locale}
                    embedded={{
                      prefill: request.title ? { [request.titleColumn]: request.title } : {},
                      onDirtyChange: setDirty,
                      onCreated: (r) => { void created(r); },
                    }}
                  />
                ) : <p role="alert" className="text-red-700">This content type isn't in the Content Manager.</p>}
              </div>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
      <UnsavedDialog
        open={asking !== null}
        onCancel={() => setAsking(null)}
        onConfirm={() => { const go = asking; setAsking(null); setDirty(false); go?.(); }}
      />
    </>
  );
}

/**
 * The target's own edit form (type, document id, locale), with its own Save and status, and
 * "Open full page" for its normal route. Its Save is independent of the form it was opened from;
 * closing over unsaved changes asks as the page guard does.
 */
function RelatedEntryDialog({ target, onClose }: { target: RelatedTarget; onClose: () => void }) {
  const navigate = useNavigate();
  const { defaultCode } = useLocales();
  const t = findType(target.type);
  const locale = t?.localized ? target.locale ?? defaultCode : defaultCode;
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState<(() => void) | null>(null);
  const leave = (go: () => void) => (dirty ? setAsking(() => go) : go());
  const openFull = t ? () => leave(() => { onClose(); navigate(editPath(t, target.documentId, locale)); }) : undefined;
  return (
    <>
      <Dialog.Root open onOpenChange={(d) => { if (!d.open) leave(onClose); }}>
        <Portal>
          <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
          <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <Dialog.Content className="flex max-h-[calc(100vh-2rem)] w-[60rem] max-w-full flex-col rounded-md bg-neutral-100 shadow-xl">
              <div className="flex items-center justify-between rounded-t-md border-b border-neutral-150 bg-neutral-0 px-6 py-4">
                <Dialog.Title className="font-semibold text-neutral-800">Edit a relation</Dialog.Title>
                <button type="button" aria-label="Close" onClick={() => leave(onClose)} className="rounded p-1 text-neutral-500 hover:bg-neutral-100"><X size={16} /></button>
              </div>
              <div className="min-h-0 overflow-y-auto px-6 py-5">
                {t ? (
                  <EditScreen
                    t={t}
                    documentId={t.kind === "single" ? null : target.documentId}
                    locale={locale}
                    embedded={{
                      readOnly: target.readOnly,
                      onDirtyChange: setDirty,
                      actions: (
                        <button type="button" onClick={openFull}
                          className="flex items-center gap-1.5 rounded border border-neutral-200 bg-neutral-0 px-3 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500">
                          <ExternalLink size={14} /> Open full page
                        </button>
                      ),
                    }}
                  />
                ) : <p role="alert" className="text-red-700">This content type isn't in the Content Manager.</p>}
              </div>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
      <UnsavedDialog
        open={asking !== null}
        onCancel={() => setAsking(null)}
        onConfirm={() => { const go = asking; setAsking(null); setDirty(false); go?.(); }}
      />
    </>
  );
}

type MenuPublish = {
  canUnpublish: boolean; canDiscard: boolean; onUnpublish: () => void; onDiscard: () => void;
  /** Chunk 09: hidden when none of the person's roles may (disabled is for the record's state). */
  showUnpublish: boolean; showDiscard: boolean;
};

/**
 * The locale switcher with each locale's status, and an "Outdated" mark on translations whose
 * source changed since they were marked (one read of translation_todo for the document).
 */
const EditLocaleSwitcher = observer(({ t, documentId, locale, versions, onPick }: {
  t: ContentType; documentId: string; locale: string; versions: readonly ContentRow[]; onPick: (code: string) => void;
}) => {
  const db = useDb();
  const { items } = useCollection(db.translation_todo.where({ type: t.key, document_id: documentId, state: "outdated" }));
  return (
    <LocaleSwitcher
      value={locale}
      versions={versions}
      draftAndPublish={t.draftAndPublish}
      outdated={items.map((r) => String(r.locale))}
      onPick={(code) => onPick(code)}
    />
  );
});

/** The edit view's ⋯ menu. `onHistory` undefined shows Content History disabled (an entry or
 *  locale not saved, or deleted: chunk 13, history-page.md "Route and entry point"). */
export function HeaderMenu({
  t, locale, localeName, onMarkTranslated, onDuplicate, onCopyId, onDelete, publish, onHistory, onAddToRelease,
}: {
  t: ContentType; locale: string; localeName: string; onMarkTranslated?: () => void;
  onDuplicate?: () => void; onCopyId?: () => void; onDelete?: (all: boolean) => void;
  publish?: MenuPublish; onHistory?: () => void;
  /** Chunk 14: draft & publish types, saved entries, people who may publish this language. */
  onAddToRelease?: () => void;
}) {
  const item = "flex cursor-pointer items-center gap-2 px-3 py-1.5 data-[highlighted]:bg-primary-100 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40";
  return (
    <Menu.Root
      onSelect={(d) => {
        if (d.value === "release") onAddToRelease?.();
        else if (d.value === "history") onHistory?.();
        else if (d.value === "mark") onMarkTranslated?.();
        else if (d.value === "unpublish") publish?.onUnpublish();
        else if (d.value === "discard") publish?.onDiscard();
        else if (d.value === "duplicate") onDuplicate?.();
        else if (d.value === "copy") onCopyId?.();
        else if (d.value === "delete-locale") onDelete?.(false);
        else if (d.value === "delete-all") onDelete?.(true);
      }}
    >
      <Menu.Trigger aria-label="More actions" className="flex h-8 w-8 items-center justify-center rounded border border-neutral-200 bg-neutral-0 text-neutral-600 hover:border-neutral-500">
        <Ellipsis size={16} />
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content className="z-50 min-w-60 rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
            {onAddToRelease && <Menu.Item value="release" className={item}><PackageCheck size={14} /> Add to release</Menu.Item>}
            <Menu.Item value="history" disabled={!onHistory} className={item}><History size={14} /> Content History</Menu.Item>
            {(publish || onMarkTranslated || onDuplicate || onCopyId || onDelete) && <Menu.Separator className="my-1 border-neutral-150" />}
            {publish && (
              <>
                {publish.showUnpublish && <Menu.Item value="unpublish" disabled={!publish.canUnpublish} className={`${item} text-red-600`}><EyeOff size={14} /> Unpublish</Menu.Item>}
                {publish.showDiscard && <Menu.Item value="discard" disabled={!publish.canDiscard} className={`${item} text-red-600`}><Undo2 size={14} /> Discard changes</Menu.Item>}
                <Menu.Separator className="my-1 border-neutral-150" />
              </>
            )}
            {onMarkTranslated && (
              <>
                <Menu.Item value="mark" className={item}><CheckCheck size={14} /> Mark as translated</Menu.Item>
                <Menu.Separator className="my-1 border-neutral-150" />
              </>
            )}
            {t.kind === "collection" && onDuplicate && <Menu.Item value="duplicate" className={item}><Copy size={14} /> Duplicate</Menu.Item>}
            {onCopyId && <Menu.Item value="copy" className={item}><Copy size={14} /> Copy document ID</Menu.Item>}
            {onDelete && <Menu.Separator className="my-1 border-neutral-150" />}
            {!onDelete ? null : t.localized ? (
              <>
                <Menu.Item value="delete-locale" className={`${item} text-red-600`}><Trash2 size={14} /> Delete entry ({localeName})</Menu.Item>
                <Menu.Item value="delete-all" className={`${item} text-red-600`}><Trash2 size={14} /> Delete entry (all locales)</Menu.Item>
              </>
            ) : (
              <Menu.Item value="delete-all" className={`${item} text-red-600`}><Trash2 size={14} /> Delete entry</Menu.Item>
            )}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
}

/**
 * The Published tab: the published row of the document in this locale and its component and
 * block trees, read-only (a component draft of its own, never saved).
 */
const PublishedVersion = observer(({ t, documentId, locale, rules }: {
  t: ContentType; documentId: string; locale: string; rules: FieldRule[];
}) => {
  const db = useDb();
  const where: Record<string, unknown> = { document_id: documentId, is_list_row: false };
  if (t.localized) where.locale = locale;
  const { items, loadState, error } = useCollection<ContentRow>(entityOf(db, t.entity).where(where));
  const pub = items[0];
  const draft = useMemo(() => new ComponentDraft(cachedRules), []);
  useDraftVersion(draft);
  const relations = useMemo(() => new RelationDraft(), []);
  if (error) return <p role="alert" className="text-red-700">{error}</p>;
  if (!pub) return loadState === "complete" ? <p className="text-neutral-600">Not published yet.</p> : <EditSkeleton />;
  const render = (rule: FieldRule) => {
    // Chunk 03: the published version's relations, read-only (a plan's published product, the
    // published plans of a published product).
    if (isRelationRule(rule)) {
      return (
        <RelationField rule={rule} entry={{ locale: t.localized ? locale : null, model: pub }} relations={relations} readOnly
          draft={draft} parentId={String(pub.id)}
          value={isToOneRule(rule) ? pub[rule.column] ?? null : undefined} />
      );
    }
    if (isComponentRule(rule)) return <ComponentArea rule={rule} parentKey={ROOT} parentId={String(pub.id)} />;
    if (isMediaListRule(rule)) return <MediaListArea rule={rule} parentKey={ROOT} parentId={String(pub.id)} />;
    if (isZoneRule(rule)) return <DynamicZoneField rule={rule} parentKey={ROOT} parentId={String(pub.id)} />;
    return <FieldFor rule={rule} value={pub[rule.name] ?? null} onChange={() => undefined} disabled />;
  };
  return (
    <div aria-label="Published version">
      <p className="mb-4 rounded bg-neutral-100 px-3 py-2 text-sm text-neutral-600">
        The published version, read-only. Edit the draft and publish it to change it.
      </p>
      {/* Chunk 03: related entries opened from here open read-only. */}
      <ReadOnlyRelated>
        <ComponentsProvider draft={draft} readOnly locale={t.localized ? locale : null}>
          <FormGrid t={t} rules={rules} render={render} />
        </ComponentsProvider>
      </ReadOnlyRelated>
    </div>
  );
});

/**
 * "‹ 3 of 11 ›": the entry's place in the list it was opened from (`list=` keeps that list's
 * locale, sort, search and filters; `pos=` its place), else the type's default order.
 */
const EntryNav = observer(({ t, documentId, locale, onGo }: {
  t: ContentType; documentId: string; locale: string; onGo: (doc: string, pos: number) => void;
}) => {
  const db = useDb();
  const [params] = useSearchParams();
  const listParams = useMemo(() => {
    const p = new URLSearchParams(params.get("list") ?? "");
    if (!p.has("locale") && t.localized) p.set("locale", locale);
    return p;
  }, [params, t, locale]);
  const { where, sortCol, sortDir } = listQuery(t, listParams, undefined, { review: useReviewFilterInfo(t.key), me: usePerson()?.id ?? null });
  const coll = entityOf(db, t.entity).where(where).sort(sortCol, sortDir);
  // One window: the three rows around the entry when the list told us its place (`pos`), else
  // (opened by link, or the list moved) the first 200 rows of the same order, searched once.
  const hint = params.get("pos") === null ? null : Math.max(0, Number(params.get("pos")) || 0);
  const [lost, setLost] = useState(false);
  const scanning = hint === null || lost;
  const win = useWindow<ContentRow>(coll, scanning ? 0 : Math.max(0, hint - 1), scanning ? 200 : 3);
  const { count } = useCount(coll);
  const idx = win.items.findIndex((r) => r && String(r.document_id) === documentId);
  useEffect(() => {
    if (!scanning && win.settled && !win.error && idx < 0) setLost(true);
  }, [scanning, win.settled, win.error, idx]);

  const pos = idx >= 0 ? win.start + idx : null;
  const prev = pos !== null && pos > 0 ? win.at(pos - 1) : undefined;
  const next = pos !== null ? win.at(pos + 1) : undefined;
  const goPrev = prev ? () => onGo(String(prev.document_id), pos! - 1) : undefined;
  const goNext = next ? () => onGo(String(next.document_id), pos! + 1) : undefined;
  useEditShortcuts({ next: goNext, prev: goPrev });
  return <EntryNavigator pos={pos} total={count ?? null} onPrev={goPrev} onNext={goNext} />;
});

/* ---------------------------------------------------------------- creating an entry */

/**
 * Chunk 03, "Create a relation" (Q5): the create form inside the dialog. `prefill` goes into the
 * form's first values (the title); after Save the new row goes to `onCreated` instead of opening
 * its edit page.
 */
type EmbeddedCreate = {
  prefill: Record<string, unknown>; onDirtyChange: (dirty: boolean) => void;
  onCreated: (r: { id: number | string; document_id?: string }) => void;
};

const CreateScreen = observer(({ t, locale, translating, embedded }: { t: ContentType; locale: string; translating?: Translating; embedded?: EmbeddedCreate }) => {
  const db = useDb();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const list = params.get("list");
  const { name } = useLocales();
  const hasWorkflow = Boolean(useReviewTypes()[t.key]);
  // Chunk 07: a new locale version of an existing document, empty or filled in from another
  // locale (`?fill=en` from the worklist or the side-by-side screen fills it at once).
  const [fill, setFill] = useState<PendingFill | null>(null);
  const [fillOpen, setFillOpen] = useState(false);
  const sourceDraft = useMemo(() => new ComponentDraft(cachedRules), [fill?.sourceId]); // eslint-disable-line react-hooks/exhaustive-deps
  const others = translating?.versions.filter((v) => v.locale !== locale) ?? [];
  const { rules, error: rulesError } = useFieldRules(t.key);
  const [initial, setInitial] = useState<Record<string, unknown> | null>(null);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [unlinked, setUnlinked] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const done = useRef(false);
  // Components added before the first save are written once the entry exists (its id).
  const draft = useMemo(() => new ComponentDraft(cachedRules), []);
  useDraftVersion(draft);
  // Chunk 03: plans or categories added to a new product are connected once it exists.
  const relations = useMemo(() => new RelationDraft(), []);
  useRelations(relations);

  const generate = async (rule: FieldRule, from: Record<string, unknown>) => {
    const o = await db.run.generate_uid.start({
      type: t.key, field: rule.name, values: rule.target ? { [rule.target]: from[rule.target] ?? "" } : {},
      ...(t.localized ? { locale } : {}),
    }).done;
    return o.ok ? (o.value as { value: string }).value : undefined;
  };

  // Defaults once the rules are known: toggles with a default, and a required slug without a
  // target (a page's) filled with the first free default.
  useEffect(() => {
    if (!rules || initial) return;
    const start: Record<string, unknown> = {};
    for (const r of rules) if (r.kind === "bool" && r.default !== null && r.default !== undefined) start[r.name] = r.default;
    setInitial(start);
    // The picker's search text is a change: Cancel then asks before throwing it away.
    setValues({ ...start, ...(embedded?.prefill ?? {}) });
    const asked = embedded ? null : params.get("fill");
    if (translating && asked && others.some((v) => v.locale === asked)) { startFill(asked); return; }
    for (const r of rules) {
      if (r.kind === "uid" && r.required && !r.target) {
        void generate(r, start).then((v) => {
          if (v === undefined) return;
          setInitial((i) => ({ ...i, [r.name]: v }));
          setValues((vals) => (vals[r.name] === undefined ? { ...vals, [r.name]: v } : vals));
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules]);

  // The slug follows its target (the title) until the user edits it (Q2).
  const followers = (rules ?? []).filter((r) => r.kind === "uid" && r.target && !unlinked[r.name]);
  const targetKey = followers.map((r) => String(values[r.target!] ?? "")).join("\u0001");
  useEffect(() => {
    if (followers.length === 0) return;
    const h = setTimeout(() => {
      for (const r of followers) {
        if (!values[r.target!]) { setValues((v) => ({ ...v, [r.name]: null })); continue; }
        void generate(r, values).then((v) => {
          if (v !== undefined) setValues((vals) => (unlinkedRef.current[r.name] ? vals : { ...vals, [r.name]: v }));
        });
      }
    }, 300);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);
  const unlinkedRef = useRef(unlinked);
  unlinkedRef.current = unlinked;

  const dirty = !done.current && initial !== null &&
    (draft.isDirty || relations.isDirty || fill !== null || Object.keys({ ...initial, ...values }).some((k) => !same(values[k], initial[k])));
  // Inside the "Create a relation" dialog the dialog asks before closing instead (`embedded`,
  // fixed for the form's life, so the hook order never changes).
  const { blocker, allowNext } = embedded ? NO_GUARD : useUnsavedGuard(dirty);
  useLeaveWarning(dirty && Boolean(embedded));
  const onDirtyChange = embedded?.onDirtyChange;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  const scope = useRef<HTMLDivElement>(null);

  // The form takes the source's draft fields; its trees show as a pending copy until Save.
  function startFill(code: string) {
    const src = others.find((v) => v.locale === code);
    setFillOpen(false);
    if (!src || !rules) return;
    const filled: Record<string, unknown> = {};
    for (const r of rules) {
      if (isComponentRule(r) || isZoneRule(r) || isMediaListRule(r)) continue;
      // A to-one relation fills its column; an inverse one belongs to the other entries.
      if (isRelationRule(r)) { if (isToOneRule(r)) filled[r.column] = src[r.column] ?? null; continue; }
      filled[r.name] = src[r.name] ?? null;
    }
    setValues(filled);
    // A copied slug stays as copied (it no longer follows the title).
    setUnlinked(Object.fromEntries(rules.filter((r) => r.kind === "uid").map((r) => [r.name, true])));
    draft.revert();
    setErrors({});
    setFill({ from: code, filledAt: new Date().toISOString(), sourceId: String(src.id) });
  }
  function undoFill() {
    setValues(initial ?? {});
    setUnlinked({});
    setFill(null);
  }

  async function save() {
    if (busy || !rules) return;
    if (!fill && draft.isDirty && draft.check(t.draftAndPublish) > 0) { showToast(VALIDATION_TOAST, "error"); return; }
    setBusy(true);
    const send = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== undefined && v !== ""));
    // A filled form sends every field (a cleared one as null): the source fills only what is missing.
    const outcome = translating
      ? await db.run.create_translation.start({
          type: t.key, document_id: translating.documentId, locale,
          values: fill ? Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === "" ? null : v ?? null])) : send,
          ...(fill ? { from_locale: fill.from, filled_at: fill.filledAt } : {}),
        }).done
      : await db.run.create_entry.start({ type: t.key, values: send, ...(t.localized ? { locale } : {}) }).done;
    if (!outcome.ok) {
      setBusy(false);
      const fe = entryErrors(outcome.error, rules);
      setErrors(fe);
      showToast(Object.keys(fe).length ? VALIDATION_TOAST : refusalText(outcome.error.message), "error");
      return;
    }
    const r = outcome.value as { document_id?: string; id: number; source_changed?: boolean; dropped_links?: number };
    const comps = !fill && draft.isDirty ? await draft.save(String(r.id), apiWriter(db)) : null;
    const doc0 = translating ? translating.documentId : r.document_id;
    const refusedLink = relations.isDirty && doc0 ? await saveRelations(relations, rules, doc0, apiWriter(db)) : null;
    // Chunk 13: the create action recorded the first version of the row alone; components saved
    // after it are recorded now (the same person within 10 s: merged into that first version).
    const doc = translating ? translating.documentId : r.document_id;
    if (comps?.ok && doc) recordVersion(db, t.key, doc, t.localized ? locale : null);
    setBusy(false);
    done.current = true;
    allowNext();
    if (comps && !comps.ok) showToast(`Created document; a component wasn't saved: ${componentToast(comps)}`, "error");
    else if (refusedLink !== null) showToast(`Created document; a relation wasn't saved: ${refusalText(refusedLink)}`, "error");
    else if (fill && r.source_changed) showToast(`Created document; ${name(fill.from)} changed after you filled in, so the latest version was copied${droppedText(r.dropped_links, name(locale))}`);
    else if (fill && r.dropped_links) showToast(`Created document${droppedText(r.dropped_links, name(locale))}`);
    else showToast("Created document");
    // Chunk 03: created from a relation picker, the new row goes back to it.
    if (embedded) { embedded.onCreated(r); return; }
    // A single type's screen, and a new locale version, turn into the edit form by themselves
    // once the row arrives.
    if (t.kind === "collection" && !translating && r.document_id) navigate(editPath(t, r.document_id, locale, list ?? undefined), { replace: true });
  }

  useEditShortcuts({ save, help: () => setHelp(true) }, embedded ? scope : undefined);

  const set = (name: string, v: unknown) => {
    setValues((vals) => ({ ...vals, [name]: v }));
    if (errors[name]) setErrors((e) => { const { [name]: _, ...rest } = e; return rest; });
  };

  const renderField = (rule: FieldRule) => fill && isStoringListRule(rule) ? (
    <PendingCopy from={name(fill.from)} onUndo={undoFill}>
      <StoringRelationField rule={rule} entry={{ locale: t.localized ? fill.from : null, model: null }} draft={sourceDraft} parentId={fill.sourceId} readOnly />
    </PendingCopy>
  ) : fill && (isComponentRule(rule) || isZoneRule(rule) || isMediaListRule(rule)) ? (
    <PendingCopy from={name(fill.from)} onUndo={undoFill}>
      <ComponentsProvider draft={sourceDraft} readOnly locale={t.localized ? fill.from : null}>
        {isComponentRule(rule)
          ? <ComponentArea rule={rule} parentKey={ROOT} parentId={fill.sourceId} />
          : isMediaListRule(rule) ? <MediaListArea rule={rule} parentKey={ROOT} parentId={fill.sourceId} />
            : <DynamicZoneField rule={rule} parentKey={ROOT} parentId={fill.sourceId} />}
      </ComponentsProvider>
    </PendingCopy>
  ) : isComponentRule(rule) ? (
    <ComponentArea rule={rule} parentKey={ROOT} parentId={null} />
  ) : isMediaListRule(rule) ? (
    <MediaListArea rule={rule} parentKey={ROOT} parentId={null} />
  ) : isZoneRule(rule) ? (
    <DynamicZoneField rule={rule} parentKey={ROOT} parentId={null} />
  ) : isRelationRule(rule) ? (
    <RelationField
      rule={rule}
      entry={{ locale: t.localized ? locale : null, model: null }}
      relations={relations}
      draft={draft}
      parentId={null}
      readOnly={false}
      value={isToOneRule(rule) ? values[rule.column] ?? null : undefined}
      onChange={isToOneRule(rule) ? (v) => { set(rule.column, v); if (errors[rule.name]) setErrors((e) => { const { [rule.name]: _, ...rest } = e; return rest; }); } : undefined}
      error={errors[rule.name]}
    />
  ) : (
    <FieldFor
      rule={rule}
      value={values[rule.name] ?? null}
      onChange={(v) => set(rule.name, v)}
      error={errors[rule.name]}
      uid={rule.kind === "uid" ? {
        loadedValue: null,
        linked: Boolean(rule.target) && !unlinked[rule.name],
        onUserEdit: () => setUnlinked((u) => ({ ...u, [rule.name]: true })),
        regenerate: () => generate(rule, values),
        check: async (value) => {
          const o = await db.run.check_uid.start({ type: t.key, field: rule.name, value, ...(t.localized ? { locale } : {}) }).done;
          return o.ok ? (o.value as { available: boolean }).available : undefined;
        },
      } : undefined}
    />
  );

  const title = t.kind === "single" ? t.displayName : translating ? `Create ${name(locale)} locale` : "Create an entry";
  const sourceTitle = translating ? String(translating.versions[0]?.[t.titleColumn] ?? "") : "";
  if (embedded) {
    return (
      <RelatedEntries>
        <div ref={scope} data-embedded-editor className="@container flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h3 className="text-xl font-semibold text-neutral-800">{t.displayName}: create an entry</h3>
              <p className="mt-1 text-neutral-600">
                {t.localized ? `In ${name(locale)}. ` : ""}It is created when you save here, then added to the relation.
              </p>
              {t.draftAndPublish && <div className="mt-2"><StatusBadge status="draft" /></div>}
            </div>
            <button type="button" onClick={() => { void save(); }} disabled={initial === null || busy}
              className="rounded bg-primary-600 px-4 py-1.5 font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50">
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
          {rulesError && <p role="alert" className="text-red-700">{rulesError}</p>}
          <div className="min-w-0 rounded-md bg-neutral-0 p-6 shadow-sm">
            {rules ? (
              <ComponentsProvider draft={draft} locale={t.localized ? locale : null}>
                <FormGrid t={t} rules={rules} render={renderField} />
              </ComponentsProvider>
            ) : <EditSkeleton />}
          </div>
        </div>
      </RelatedEntries>
    );
  }
  return (
    <RelatedEntries>
    <div className="@container px-10 py-8">
      <button
        type="button"
        onClick={() => navigate(t.kind === "single" ? "/content-manager" : listPath(t, locale, list))}
        className="mb-3 flex items-center gap-1 text-sm font-semibold text-primary-600 hover:underline"
      >
        <ArrowLeft size={14} /> Back
      </button>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[2rem] leading-tight font-semibold text-neutral-800">{title}</h1>
          {t.kind === "single" && (
            <p className="mt-1 text-neutral-600">Not created in {name(locale)} yet; Save creates it.</p>
          )}
          {translating && t.kind === "collection" && (
            <p className="mt-1 text-neutral-600">A new {name(locale)} version of “{sourceTitle || "Untitled"}”; nothing is stored until you save.</p>
          )}
          {t.draftAndPublish && <div className="mt-2"><StatusBadge status="draft" /></div>}
        </div>
        <div className="flex items-center gap-2">
          {translating ? (
            <>
              <FillButton disabled={others.length === 0} onClick={() => setFillOpen(true)} />
              <LocaleSwitcher
                value={locale}
                versions={translating.versions}
                draftAndPublish={t.draftAndPublish}
                onPick={(code) => navigate(editPath(t, translating.documentId, code, list ?? undefined))}
              />
            </>
          ) : t.localized && (
            <LocalePicker
              value={locale}
              onChange={(v) => navigate(t.kind === "single" ? editPath(t, "", v) : `/content-manager/collection-types/${t.key}/create?locale=${v}${list ? `&list=${encodeURIComponent(list)}` : ""}`)}
            />
          )}
          {/* Chunk 13: Content History stays disabled until the entry (or locale) is saved. */}
          <HeaderMenu t={t} locale={locale} localeName={name(locale)} />
        </div>
      </div>
      {rulesError && <p role="alert" className="mt-4 text-red-700">{rulesError}</p>}
      <div className="mt-6 grid gap-6 @5xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="grid content-start gap-4 @xl:grid-cols-2 @5xl:order-2 @5xl:grid-cols-1">
          {/* A new entry is a change by itself: Save works as soon as the form is ready, even
              with only defaults; the hooks refuse what isn't valid. */}
          <EntryPanel
            draftAndPublish={t.draftAndPublish} canSave={initial !== null} saving={busy} onSave={save}
            publish={{ disabled: true, reason: "Save the entry first", busy: false, onPublish: () => undefined }}
          />
          {/* Chunk 12: a new entry (or a locale not created yet) has no stage until it is saved. */}
          {hasWorkflow && <ReviewPanel entry={null} opts={null} error={null} stages={[]} onChanged={() => undefined} />}
        </div>
        <div className="min-w-0 rounded-md bg-neutral-0 p-6 shadow-sm">
          {rules ? (
            <ComponentsProvider draft={draft} locale={t.localized ? locale : null}>
              <FormGrid t={t} rules={rules} render={renderField} />
            </ComponentsProvider>
          ) : <EditSkeleton />}
        </div>
      </div>
      <UnsavedDialog
        open={blocker.state === "blocked"}
        onCancel={() => blocker.state === "blocked" && blocker.reset()}
        onConfirm={() => blocker.state === "blocked" && blocker.proceed()}
      />
      <ShortcutsSheet open={help} onClose={() => setHelp(false)} />
      {fillOpen && (
        <FillDialog options={others.map((v) => ({ value: String(v.locale), label: name(String(v.locale)) }))} onCancel={() => setFillOpen(false)} onFill={startFill} />
      )}
    </div>
    </RelatedEntries>
  );
});

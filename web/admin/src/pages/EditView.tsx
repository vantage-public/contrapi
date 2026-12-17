import { Menu } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { observer, useCollection, useCount, useServo, useWindow } from "@vantage-ui/client/react";
import { ArrowLeft, Copy, Ellipsis, EyeOff, FileX, Trash2, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { editPath, findType, listPath, localeName, type ContentType } from "../contentTypes";
import { entityOf, mayPublish, useDb, type ContentRow } from "../db";
import { listQuery } from "../filters";
import { DeleteDialog, type DeleteRequest } from "../components/DeleteDialog";
import { showToast } from "../components/Toaster";
import { LocalePicker, StatusBadge } from "../components/ui";
import { FieldFor, FormGrid, VALIDATION_TOAST, fieldErrorsOf, refusalText } from "../components/edit/form";
import { cachedRules, loadRules, useEditShortcuts, useFieldRules, useUnsavedGuard } from "../components/edit/hooks";
import { ComponentDraft, ROOT, isComponentRule, isZoneRule, type RowModel, type Writer } from "../components/edit/componentDraft";
import { ComponentArea, ComponentsProvider, useDraftVersion } from "../components/edit/components";
import { DynamicZoneField } from "../components/edit/dynamicZone";
import {
  ChangedElsewhereBanner, ClashNotice, EntryNavigator, EntryPanel, InformationPanel, ShortcutsSheet, UnsavedDialog,
  type ElsewhereState, type PublishState,
} from "../components/edit/panels";
import { DiscardDialog, EditTabs, UnpublishDialog } from "../components/edit/publish";
import type { FieldRule } from "../components/edit/fields";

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
  const locale = t.localized ? params.get("locale") ?? "en" : "en";
  return <EditScreen key={`${t.key}|${documentId ?? ""}|${locale}`} t={t} documentId={documentId ?? null} locale={locale} />;
}

/** `/content-manager/collection-types/:type/create`. */
export function CreateView() {
  const { type } = useParams();
  const [params] = useSearchParams();
  const t = findType(type);
  if (!t) return <Navigate to="/content-manager" replace />;
  if (t.kind === "single") return <Navigate to={`/content-manager/single-types/${t.key}`} replace />;
  const locale = t.localized ? params.get("locale") ?? "en" : "en";
  return <CreateScreen key={`${t.key}|${locale}`} t={t} locale={locale} />;
}

const EditScreen = observer(({ t, documentId, locale }: { t: ContentType; documentId: string | null; locale: string }) => {
  const db = useDb();
  const where: Record<string, unknown> = { is_list_row: true };
  if (documentId) where.document_id = documentId;
  if (t.localized) where.locale = locale;
  const { items, loadState, error } = useCollection<ContentRow>(entityOf(db, t.entity).where(where));
  const model = items[0];
  // The last row seen, so a deleted entry stays readable under its banner.
  const last = useRef<ContentRow | null>(null);
  if (model) last.current = model;

  if (error) return <Frame><p role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-2 text-red-700">{error}</p></Frame>;
  if (!model && !last.current) {
    if (loadState !== "complete" && loadState !== "partial") return <Frame><EditSkeleton /></Frame>;
    if (t.kind === "single") return <CreateScreen t={t} locale={locale} />;
    return <Missing t={t} locale={locale} />;
  }
  return <ExistingEditor t={t} model={(model ?? last.current)!} deleted={!model} locale={locale} />;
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

function Missing({ t, locale }: { t: ContentType; locale: string }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  return (
    <Frame>
      <div className="flex flex-col items-center gap-3 rounded-md bg-neutral-0 py-14 text-neutral-600 shadow-sm">
        <FileX size={48} className="text-primary-200" />
        <p className="font-semibold text-neutral-800">
          This entry doesn't exist{t.localized ? ` in ${localeName(locale)}` : ""}.
        </p>
        {t.localized && <p className="text-sm">Translations arrive with chunk 07.</p>}
        <button type="button" onClick={() => navigate(listPath(t, locale, params.get("list")))} className="text-primary-600 hover:underline">
          Back to {t.displayName}
        </button>
      </div>
    </Frame>
  );
}

/* ---------------------------------------------------------------- editing an entry */

const ExistingEditor = observer(({ t, model, deleted, locale }: { t: ContentType; model: ContentRow; deleted: boolean; locale: string }) => {
  const db = useDb();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const list = params.get("list");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const servo = useServo(model as any) as any;
  const { rules, error: rulesError } = useFieldRules(t.key);
  const names = editableNames(t);
  const documentId = String(model.document_id ?? "");
  // The component rows' form state (chunk 04): edited beside the entry's draft, saved after it.
  const draft = useMemo(() => new ComponentDraft(cachedRules), []);
  useDraftVersion(draft);
  const nav = (location.state ?? null) as NavState;

  const snap = () => ({ updated_at: model.updated_at, values: Object.fromEntries(names.map((n) => [n, model[n] ?? null])) });
  const [base, setBase] = useState(snap);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [quiet, setQuiet] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<DeleteRequest | null>(null);
  const [confirmLeave, setConfirmLeave] = useState<(() => void) | null>(null);
  const [help, setHelp] = useState(false);
  const deletedByMe = useRef(false);
  // Draft & publish (chunk 06): the Draft | Published tab, Publish's progress and the ⋯ menu's
  // Unpublish / Discard changes dialogs.
  const [tab, setTab] = useState<"draft" | "published">("draft");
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

  const dirty = (Boolean(servo.$isDirty) || draft.isDirty) && !deleted;
  const { blocker, allowNext } = useUnsavedGuard(dirty);
  const who = String(model["updated_by.name"] ?? "") || "Someone";

  // Someone else's save: the row's updated_at moved and it wasn't ours.
  const external = !deleted && !saving.current && model.updated_at !== base.updated_at;
  const theirFields = external ? names.filter((n) => !same(model[n], base.values[n])) : [];
  const clashes = theirFields.filter((n) => servo.$dirty(n));
  useEffect(() => {
    if (!external || dirty) return;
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
    const entryDirty = Boolean(servo.$isDirty);
    const compDirty = draft.isDirty;
    if (deleted || saving.current || (!entryDirty && !compDirty)) return !deleted && !saving.current;
    if (compDirty && draft.check(t.draftAndPublish) > 0) { showToast(VALIDATION_TOAST, "error"); return false; }
    saving.current = true;
    setBusy(true);
    try {
      if (entryDirty) {
        const res = await servo.$flash();
        if (!res.ok) {
          const fe = fieldErrorsOf(res.error, rules);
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
      showToast("Saved document");
      return true;
    } finally {
      saving.current = false;
      setBusy(false);
    }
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
  const canPublish = mayPublish();
  const localeArg = t.localized ? { locale } : {};
  // Publish: Draft tab, a role that may publish, and something to publish (a draft, changes, or
  // an unsaved form, which Save writes first).
  const publishState: PublishState | undefined = t.draftAndPublish ? {
    busy: publishing,
    disabled: deleted || tab !== "draft" || !canPublish || (!dirty && status === "published"),
    reason: !canPublish ? "Only editors can publish" : tab !== "draft" ? "Switch to the draft to publish" : !dirty && status === "published" ? "Already published" : undefined,
    onPublish: () => { void publish(); },
  } : undefined;

  async function publish() {
    if (!publishState || publishState.disabled || publishing || saving.current) return;
    setPublishing(true);
    try {
      if (dirty && !(await save())) return;
      const o = await db.run.publish_entries.start({ type: t.key, document_ids: [documentId], ...localeArg }).done;
      if (!o.ok) {
        // A field's refusal goes under the field; a component's under its component field.
        const fe = fieldErrorsOf(o.error, rules);
        setErrors(fe);
        const inComponents = Object.keys(fe).length === 0 && draft.check(false) > 0;
        showToast(Object.keys(fe).length || inComponents ? VALIDATION_TOAST : refusalText(o.error.message), "error");
        return;
      }
      showToast("Published document");
    } finally {
      setPublishing(false);
    }
  }

  // Unpublish: a Published entry goes at once; a Modified one asks Keep draft / Replace draft.
  async function unpublish(replaceDraft: boolean) {
    setDialogPending(true);
    setDialogError(null);
    if (replaceDraft) { servo.$revert(); draft.revert(); }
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
    const o = await db.run.discard_draft.start({ type: t.key, document_id: documentId, ...localeArg }).done;
    setDialogPending(false);
    if (!o.ok) { setDialogError(refusalText(o.error.message)); return; }
    setDialog(null);
    setErrors({});
    showToast("Changes discarded");
  }

  useEditShortcuts({ save: () => { void save(); }, publish: () => { void publish(); }, help: () => setHelp(true) });

  const set = (name: string, v: unknown) => {
    servo[name] = v;
    if (errors[name]) setErrors((e) => { const { [name]: _, ...rest } = e; return rest; });
  };

  const title = t.kind === "single" ? t.displayName : String(val(t.titleColumn) ?? "") || "Untitled";

  // When it was published: D&P types read their published row's date with the draft row
  // (`published_version_at`), so no second query; the others' only row is the published one.
  const publishedAt = (row(t.draftAndPublish ? "published_version_at" : "published_at") as string | null) ?? null;

  const renderField = (rule: FieldRule) => {
    if (isComponentRule(rule)) return <ComponentArea rule={rule} parentKey={ROOT} parentId={String(model.id)} />;
    if (isZoneRule(rule)) return <DynamicZoneField rule={rule} parentKey={ROOT} parentId={String(model.id)} />;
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
        disabled={deleted}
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

  return (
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
          {t.localized && (
            <LocalePicker value={locale} onChange={(v) => navigate(editPath(t, documentId, v, list ?? undefined))} />
          )}
          <HeaderMenu
            t={t}
            locale={locale}
            onDuplicate={() => leave(() => { void duplicate(); })}
            onCopyId={() => { void navigator.clipboard?.writeText(documentId); showToast("Copied document ID"); }}
            onDelete={(allLocales) => setDeleting({ documentIds: [documentId], allLocales, title })}
            publish={t.draftAndPublish && !deleted ? {
              canUnpublish: canPublish && hasPublished,
              canDiscard: status === "modified",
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

      <div className="mt-6 grid gap-6 @5xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="grid content-start gap-4 @xl:grid-cols-2 @5xl:sticky @5xl:top-4 @5xl:order-2 @5xl:grid-cols-1 @5xl:self-start">
          <EntryPanel draftAndPublish={t.draftAndPublish} canSave={dirty && tab === "draft"} saving={busy} onSave={() => { void save(); }} publish={publishState} />
          <InformationPanel
            createdAt={row("created_at") as string}
            createdBy={row("created_by.name") as string | null}
            updatedAt={row(t.draftAndPublish ? "content_updated_at" : "updated_at") as string}
            updatedBy={row("updated_by.name") as string | null}
            publishedAt={publishedAt}
            publishedBy={t.draftAndPublish ? (row("published_by_name") as string | null) : null}
            documentId={documentId}
          />
        </div>
        <div className="min-w-0 rounded-md bg-neutral-0 shadow-sm">
          {t.draftAndPublish && (
            <div className="px-6 pt-2">
              <EditTabs value={tab} onChange={setTab} published={hasPublished && !deleted} />
            </div>
          )}
          <div className="p-6">
            {!rules ? <EditSkeleton /> : tab === "published" && hasPublished ? (
              <PublishedVersion t={t} documentId={documentId} locale={locale} rules={rules} />
            ) : (
              <ComponentsProvider draft={draft} readOnly={deleted}>
                <FormGrid t={t} rules={rules} render={renderField} />
              </ComponentsProvider>
            )}
          </div>
        </div>
      </div>

      <UnsavedDialog
        open={blocker.state === "blocked" || confirmLeave !== null}
        onCancel={() => { if (blocker.state === "blocked") blocker.reset(); setConfirmLeave(null); }}
        onConfirm={() => {
          servo.$revert();
          draft.revert();
          if (blocker.state === "blocked") blocker.proceed();
          const go = confirmLeave;
          setConfirmLeave(null);
          go?.();
        }}
      />
      <ShortcutsSheet open={help} onClose={() => setHelp(false)} />
      {dialog === "unpublish" && (
        <UnpublishDialog pending={dialogPending} error={dialogError} onCancel={() => setDialog(null)} onConfirm={(r) => { void unpublish(r); }} />
      )}
      {dialog === "discard" && (
        <DiscardDialog pending={dialogPending} error={dialogError} onCancel={() => setDialog(null)} onConfirm={() => { void discard(); }} />
      )}
      {deleting && (
        <DeleteDialog
          t={t}
          locale={locale}
          request={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            deletedByMe.current = true;
            setDeleting(null);
            allowNext();
            showToast("Deleted document");
            navigate(t.kind === "single" ? "/content-manager" : listPath(t, locale, list));
          }}
        />
      )}
    </div>
  );
});

type MenuPublish = { canUnpublish: boolean; canDiscard: boolean; onUnpublish: () => void; onDiscard: () => void };

function HeaderMenu({
  t, locale, onDuplicate, onCopyId, onDelete, publish,
}: {
  t: ContentType; locale: string; onDuplicate: () => void; onCopyId: () => void; onDelete: (all: boolean) => void;
  publish?: MenuPublish;
}) {
  const item = "flex cursor-pointer items-center gap-2 px-3 py-1.5 data-[highlighted]:bg-primary-100 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40";
  return (
    <Menu.Root
      onSelect={(d) => {
        if (d.value === "unpublish") publish?.onUnpublish();
        else if (d.value === "discard") publish?.onDiscard();
        else if (d.value === "duplicate") onDuplicate();
        else if (d.value === "copy") onCopyId();
        else if (d.value === "delete-locale") onDelete(false);
        else if (d.value === "delete-all") onDelete(true);
      }}
    >
      <Menu.Trigger aria-label="More actions" className="flex h-8 w-8 items-center justify-center rounded border border-neutral-200 bg-neutral-0 text-neutral-600 hover:border-neutral-500">
        <Ellipsis size={16} />
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content className="z-50 min-w-60 rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
            {publish && (
              <>
                <Menu.Item value="unpublish" disabled={!publish.canUnpublish} className={`${item} text-red-600`}><EyeOff size={14} /> Unpublish</Menu.Item>
                <Menu.Item value="discard" disabled={!publish.canDiscard} className={`${item} text-red-600`}><Undo2 size={14} /> Discard changes</Menu.Item>
                <Menu.Separator className="my-1 border-neutral-150" />
              </>
            )}
            {t.kind === "collection" && <Menu.Item value="duplicate" className={item}><Copy size={14} /> Duplicate</Menu.Item>}
            <Menu.Item value="copy" className={item}><Copy size={14} /> Copy document ID</Menu.Item>
            <Menu.Separator className="my-1 border-neutral-150" />
            {t.localized ? (
              <>
                <Menu.Item value="delete-locale" className={`${item} text-red-600`}><Trash2 size={14} /> Delete entry ({localeName(locale)} ({locale}))</Menu.Item>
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
  if (error) return <p role="alert" className="text-red-700">{error}</p>;
  if (!pub) return loadState === "complete" ? <p className="text-neutral-600">Not published yet.</p> : <EditSkeleton />;
  const render = (rule: FieldRule) => {
    if (isComponentRule(rule)) return <ComponentArea rule={rule} parentKey={ROOT} parentId={String(pub.id)} />;
    if (isZoneRule(rule)) return <DynamicZoneField rule={rule} parentKey={ROOT} parentId={String(pub.id)} />;
    return <FieldFor rule={rule} value={pub[rule.name] ?? null} onChange={() => undefined} disabled />;
  };
  return (
    <div aria-label="Published version">
      <p className="mb-4 rounded bg-neutral-100 px-3 py-2 text-sm text-neutral-600">
        The published version, read-only. Edit the draft and publish it to change it.
      </p>
      <ComponentsProvider draft={draft} readOnly>
        <FormGrid t={t} rules={rules} render={render} />
      </ComponentsProvider>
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
  const { where, sortCol, sortDir } = listQuery(t, listParams);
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

const CreateScreen = observer(({ t, locale }: { t: ContentType; locale: string }) => {
  const db = useDb();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const list = params.get("list");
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
    setValues(start);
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
    (draft.isDirty || Object.keys({ ...initial, ...values }).some((k) => !same(values[k], initial[k])));
  const { blocker, allowNext } = useUnsavedGuard(dirty);

  async function save() {
    if (busy || !rules) return;
    if (draft.isDirty && draft.check(t.draftAndPublish) > 0) { showToast(VALIDATION_TOAST, "error"); return; }
    setBusy(true);
    const send = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== undefined && v !== ""));
    const outcome = await db.run.create_entry.start({ type: t.key, values: send, ...(t.localized ? { locale } : {}) }).done;
    if (!outcome.ok) {
      setBusy(false);
      const fe = fieldErrorsOf(outcome.error, rules);
      setErrors(fe);
      showToast(Object.keys(fe).length ? VALIDATION_TOAST : refusalText(outcome.error.message), "error");
      return;
    }
    const r = outcome.value as { document_id: string; id: number };
    const comps = draft.isDirty ? await draft.save(String(r.id), apiWriter(db)) : null;
    setBusy(false);
    done.current = true;
    allowNext();
    if (comps && !comps.ok) showToast(`Created document; a component wasn't saved: ${componentToast(comps)}`, "error");
    else showToast("Created document");
    // A single type's screen turns into the edit form by itself once the row arrives.
    if (t.kind === "collection") navigate(editPath(t, r.document_id, locale, list ?? undefined), { replace: true });
  }

  useEditShortcuts({ save, help: () => setHelp(true) });

  const set = (name: string, v: unknown) => {
    setValues((vals) => ({ ...vals, [name]: v }));
    if (errors[name]) setErrors((e) => { const { [name]: _, ...rest } = e; return rest; });
  };

  const renderField = (rule: FieldRule) => isComponentRule(rule) ? (
    <ComponentArea rule={rule} parentKey={ROOT} parentId={null} />
  ) : isZoneRule(rule) ? (
    <DynamicZoneField rule={rule} parentKey={ROOT} parentId={null} />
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

  const title = t.kind === "single" ? t.displayName : "Create an entry";
  return (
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
            <p className="mt-1 text-neutral-600">Not created in {localeName(locale)} yet; Save creates it.</p>
          )}
          {t.draftAndPublish && <div className="mt-2"><StatusBadge status="draft" /></div>}
        </div>
        {t.localized && (
          <LocalePicker
            value={locale}
            onChange={(v) => navigate(t.kind === "single" ? editPath(t, "", v) : `/content-manager/collection-types/${t.key}/create?locale=${v}${list ? `&list=${encodeURIComponent(list)}` : ""}`)}
          />
        )}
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
        </div>
        <div className="min-w-0 rounded-md bg-neutral-0 p-6 shadow-sm">
          {rules ? (
            <ComponentsProvider draft={draft}>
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
    </div>
  );
});

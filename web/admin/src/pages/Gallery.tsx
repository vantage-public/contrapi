import { useState, type ReactNode } from "react";
import { findType } from "../contentTypes";
import { StatusBadge } from "../components/ui";
import { BlocksEditor } from "../components/edit/BlocksEditor";
import {
  BooleanToggle, EnumSelect, FieldPlaceholder, JsonEditor, NumberField, TextAreaField, TextField, type FieldRule,
} from "../components/edit/fields";
import { FieldFor, FormGrid } from "../components/edit/form";
import {
  ChangedElsewhereBanner, ClashNotice, EntryNavigator, EntryPanel, InformationPanel, ShortcutsSheet, UnsavedDialog,
} from "../components/edit/panels";
import { UidInput } from "../components/edit/UidInput";
import { DiscardDialog, EditTabs, UnpublishDialog } from "../components/edit/publish";
import { EditSkeleton } from "./EditView";
import { ComponentSections } from "./ComponentGallery";
import { ZoneSections } from "./ZoneGallery";
import { TranslationSections } from "./TranslationGallery";
import { RolesSections } from "./RolesGallery";
import { ReviewSections } from "./ReviewGallery";
import { HistorySections } from "./HistoryGallery";
import { ReleaseSections } from "./ReleasesGallery";
import { MediaSections } from "./MediaGallery";

/*
 * /gallery: the edit view's components on sample data, in every state (empty, filled, error,
 * long text, loading), to review them before they touch the API. No server rows are read.
 */

const rule = (name: string, kind: FieldRule["kind"], label: string, extra: Partial<FieldRule> = {}): FieldRule => ({
  name, kind, label, required: false, max_length: kind === "string" ? 255 : null, min_length: null, target: null,
  default: null, hint: null, ...extra,
});

const DESCRIPTION = rule("description", "text", "Description", { required: true, hint: "Appears on the /blog page" });

const ARTICLE_RULES: FieldRule[] = [
  rule("title", "string", "Title"),
  DESCRIPTION,
  rule("slug", "uid", "Slug", { target: "title" }),
  rule("content", "blocks", "Content"),
];

const text = (t: string, marks: Record<string, boolean> = {}) => ({ type: "text", text: t, ...marks });

/** Every block type and modifier the editor supports, in Strapi's stored shape. */
const SAMPLE = JSON.stringify([
  { type: "heading", level: 2, children: [text("Not a Guide to Integrating Strapi with Next.js")] },
  { type: "paragraph", children: [text("Plain, "), text("bold", { bold: true }), text(", "), text("italic", { italic: true }), text(", "), text("underlined", { underline: true }), text(", "), text("struck", { strikethrough: true }), text(" and "), text("inline code", { code: true }), text(", with a "), { type: "link", url: "https://strapi.io", children: [text("link")] }, text(".")] },
  { type: "heading", level: 3, children: [text("Why go orbital")] },
  { type: "list", format: "unordered", children: [
    { type: "list-item", children: [text("Content once, everywhere")] },
    { type: "list-item", children: [text("Editors stay in control")] },
    { type: "list", format: "unordered", children: [{ type: "list-item", children: [text("Nested point")] }] },
  ] },
  { type: "list", format: "ordered", children: [
    { type: "list-item", children: [text("Model the content")] },
    { type: "list-item", children: [text("Write it")] },
  ] },
  { type: "quote", children: [text("The best CMS is the one your editors forget is there.")] },
  { type: "code", language: "typescript", children: [text("const article = await db.articles.ref(id).load();\nconsole.log(article?.title);")] },
  { type: "image", image: { url: "/uploads/orbital.png", alternativeText: "A satellite above the clouds" }, children: [text("")] },
  { type: "heading", level: 5, children: [text("Small print")] },
]);

const LONG = JSON.stringify(
  Array.from({ length: 40 }, (_, i) => ({ type: "paragraph", children: [text(`Paragraph ${i + 1}. Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore.`)] })),
);

const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();

export function Gallery() {
  return (
    <main className="min-w-0 flex-1 overflow-auto px-10 py-8">
      <h1 className="text-[2rem] font-semibold text-neutral-800">Edit view gallery</h1>
      <p className="mt-1 text-neutral-600">The edit view's components with sample data, in every state.</p>
      <div className="mt-8 flex flex-col gap-10">
        <Section title="Text field (string, max 255)">
          <Demo label="empty"><Live init={null}>{(v, s) => <TextField rule={rule("title", "string", "Title")} value={v as string | null} onChange={s} />}</Live></Demo>
          <Demo label="filled"><Live init="5 Reasons Why Your Content Needs to Go Orbital">{(v, s) => <TextField rule={rule("title", "string", "Title")} value={v as string} onChange={s} />}</Live></Demo>
          <Demo label="required, error"><TextField rule={rule("name", "string", "Name", { required: true })} value={null} onChange={() => {}} error="Name is required" /></Demo>
          <Demo label="too long"><Live init={"x".repeat(260)}>{(v, s) => <TextField rule={rule("title", "string", "Title")} value={v as string} onChange={s} error="Title can have at most 255 characters (this has 260)" />}</Live></Demo>
          <Demo label="disabled (deleted entry)"><TextField rule={rule("title", "string", "Title")} value="Read only" onChange={() => {}} disabled /></Demo>
        </Section>

        <Section title="Text area (text)">
          <Demo label="with hint"><Live init={null}>{(v, s) => <TextAreaField rule={DESCRIPTION} value={v as string | null} onChange={s} />}</Live></Demo>
          <Demo label="error"><TextAreaField rule={DESCRIPTION} value={null} onChange={() => {}} error="Description is required" /></Demo>
          <Demo label="long text"><TextAreaField rule={DESCRIPTION} value={"A long description. ".repeat(40)} onChange={() => {}} /></Demo>
        </Section>

        <Section title="Number (int) and toggle (bool)">
          <Demo label="empty"><Live init={null}>{(v, s) => <NumberField rule={rule("price", "int", "Price")} value={v} onChange={s} />}</Live></Demo>
          <Demo label="filled"><Live init={49}>{(v, s) => <NumberField rule={rule("price", "int", "Price")} value={v} onChange={s} />}</Live></Demo>
          <Demo label="error"><NumberField rule={rule("price", "int", "Price")} value="12.5" onChange={() => {}} error="Price must be a whole number" /></Demo>
          <Demo label="toggle, not set"><Live init={null}>{(v, s) => <BooleanToggle rule={rule("featured", "bool", "Featured")} value={v as boolean | null} onChange={s} />}</Live></Demo>
          <Demo label="toggle, true"><Live init={true}>{(v, s) => <BooleanToggle rule={rule("featured", "bool", "Featured")} value={v as boolean | null} onChange={s} />}</Live></Demo>
          <Demo label="toggle, required"><Live init={false}>{(v, s) => <BooleanToggle rule={rule("active", "bool", "Active", { required: true })} value={v as boolean | null} onChange={s} />}</Live></Demo>
        </Section>

        <Section title="Enumeration and JSON (for components, chunk 04)">
          <Demo label="enum, empty"><Live init={null}>{(v, s) => <EnumSelect rule={rule("variant", "enum", "Variant")} options={["primary", "secondary", "outline", "simple", "muted"]} value={v as string | null} onChange={s} />}</Live></Demo>
          <Demo label="enum, error"><EnumSelect rule={rule("variant", "enum", "Variant", { required: true })} options={["primary", "secondary"]} value={null} onChange={() => {}} error="Variant is required" /></Demo>
          <Demo label="json, valid"><Live init={'{\n  "@type": "Article"\n}'}>{(v, s) => <JsonEditor rule={rule("structuredData", "json", "Structured data")} value={v as string} onChange={s} />}</Live></Demo>
          <Demo label="json, broken"><Live init={'{ "@type": '}>{(v, s) => <JsonEditor rule={rule("structuredData", "json", "Structured data")} value={v as string} onChange={s} />}</Live></Demo>
        </Section>

        <ComponentSections Section={Section} Demo={Demo} />

        <ZoneSections Section={Section} Demo={Demo} />

        <TranslationSections Section={Section} Demo={Demo} />
        <RolesSections Section={Section} Demo={Demo} />
        <ReviewSections Section={Section} Demo={Demo} />
        <HistorySections Section={Section} Demo={Demo} />
        <ReleaseSections Section={Section} Demo={Demo} />
        <MediaSections Section={Section} Demo={Demo} />

        <Section title="Slug (uid)">
          <Demo label="follows the title (new entry)"><UidDemo init="hello-mars" linked available /></Demo>
          <Demo label="changed: Available"><UidDemo init="orbit-2" available loaded="orbit" /></Demo>
          <Demo label="changed: Unavailable"><UidDemo init="orbit" available={false} loaded="launch" /></Demo>
          <Demo label="malformed"><UidDemo init="big gap!" available={false} loaded="" /></Demo>
          <Demo label="after Duplicate"><UidDemo init="orbit-1" available loaded="orbit-1" notice="Slug changed from orbit to orbit-1" /></Demo>
          <Demo label="refused on save"><UidDemo init="orbit" available={false} loaded="orbit" error={'Slug "orbit" is already used by another article in English (en)'} /></Demo>
        </Section>

        <Section title="Blocks rich text" wide>
          <Demo label="empty" wide><Live init={null}>{(v, s) => <BlocksEditor value={v as string | null} onChange={s} />}</Live></Demo>
          <Demo label="every block type and modifier" wide><Live init={SAMPLE}>{(v, s) => <BlocksEditor value={v as string} onChange={s} />}</Live></Demo>
          <Demo label="long document" wide><Live init={LONG}>{(v, s) => <BlocksEditor value={v as string} onChange={s} />}</Live></Demo>
          <Demo label="read-only" wide><BlocksEditor value={SAMPLE} readOnly /></Demo>
          <Demo label="refused" wide><BlocksEditor value={SAMPLE} onChange={() => {}} error="Content isn't valid rich text (block 3 has no type)" /></Demo>
        </Section>

        <Section title="Fields of later chunks">
          <Demo label="relation"><FieldPlaceholder label="Categories" kind="relation" /></Demo>
          <Demo label="component"><FieldPlaceholder label="SEO" kind="component" /></Demo>
          <Demo label="dynamic zone"><FieldPlaceholder label="Dynamic zone" kind="dynamic_zone" /></Demo>
        </Section>

        <Section title="Header: status and next / previous">
          <Demo label="statuses"><div className="flex gap-2"><StatusBadge status="draft" /><StatusBadge status="published" /><StatusBadge status="modified" /></div></Demo>
          <Demo label="3 of 11"><EntryNavigator pos={2} total={11} onPrev={() => {}} onNext={() => {}} /></Demo>
          <Demo label="first"><EntryNavigator pos={0} total={11} onNext={() => {}} /></Demo>
          <Demo label="last"><EntryNavigator pos={10} total={11} onPrev={() => {}} /></Demo>
          <Demo label="loading"><EntryNavigator pos={null} total={null} /></Demo>
        </Section>

        <Section title="Right column">
          <Demo label="D&P, published, nothing changed"><EntryPanel draftAndPublish canSave={false} saving={false} onSave={() => {}} publish={{ disabled: true, reason: "Already published", busy: false, onPublish: () => {} }} /></Demo>
          <Demo label="D&P, changed"><EntryPanel draftAndPublish canSave saving={false} onSave={() => {}} publish={{ disabled: false, busy: false, onPublish: () => {} }} /></Demo>
          <Demo label="saving"><EntryPanel draftAndPublish canSave saving onSave={() => {}} publish={{ disabled: false, busy: false, onPublish: () => {} }} /></Demo>
          <Demo label="publishing"><EntryPanel draftAndPublish canSave={false} saving={false} onSave={() => {}} publish={{ disabled: false, busy: true, onPublish: () => {} }} /></Demo>
          <Demo label="author (may not publish: no Publish, chunk 09)"><EntryPanel draftAndPublish canSave saving={false} onSave={() => {}} /></Demo>
          <Demo label="information, published by">
            <InformationPanel createdAt={ago(60 * 24 * 40)} createdBy="Arthur Author" updatedAt={ago(3)} updatedBy="Arthur Author" publishedAt={ago(2)} publishedBy="Edna Editor" documentId="oqtq05m9iz4bryv5ryjf5wz2" />
          </Demo>
          <Demo label="no D&P"><EntryPanel draftAndPublish={false} canSave saving={false} onSave={() => {}} /></Demo>
          <Demo label="information, with people">
            <InformationPanel createdAt={ago(60 * 24 * 40)} createdBy="Arthur Author" updatedAt={ago(3)} updatedBy="Edna Editor" publishedAt={ago(60 * 24 * 2)} documentId="oqtq05m9iz4bryv5ryjf5wz2" />
          </Demo>
          <Demo label="information, imported, never published">
            <InformationPanel createdAt={ago(60 * 24 * 300)} updatedAt={ago(60 * 24 * 300)} publishedAt={null} documentId="p6khbwj0s2g1y8xgtl8rpsys" />
          </Demo>
        </Section>

        <Section title="Changed elsewhere">
          <Demo label="clean form" wide><ChangedElsewhereBanner state={{ kind: "quiet", who: "Sam Second" }} /></Demo>
          <Demo label="their changes are in" wide><ChangedElsewhereBanner state={{ kind: "merged", who: "Sam Second", clashes: [] }} onDismiss={() => {}} /></Demo>
          <Demo label="same field" wide>
            <ChangedElsewhereBanner state={{ kind: "merged", who: "Sam Second", clashes: ["Title"] }} onDismiss={() => {}} />
            <div className="mt-3 max-w-md">
              <TextField rule={rule("title", "string", "Title")} value="Launch day" onChange={() => {}} notice={<ClashNotice who="Sam Second" theirs="Launch day, final" onUseTheirs={() => {}} />} />
            </div>
          </Demo>
          <Demo label="deleted" wide><ChangedElsewhereBanner state={{ kind: "deleted", who: "Someone" }} onBack={() => {}} /></Demo>
        </Section>

        <Section title="Dialogs and states">
          <Demo label="unsaved changes"><DialogDemo kind="unsaved" /></Demo>
          <Demo label="keyboard shortcuts"><DialogDemo kind="shortcuts" /></Demo>
          <Demo label="unpublish a Modified entry"><PublishDialogDemo kind="unpublish" /></Demo>
          <Demo label="discard changes"><PublishDialogDemo kind="discard" /></Demo>
          <Demo label="Draft | Published tabs"><Live init="draft">{(v, s) => <EditTabs value={v as "draft" | "published"} onChange={s} published />}</Live></Demo>
          <Demo label="tabs, never published"><EditTabs value="draft" onChange={() => {}} published={false} /></Demo>
          <Demo label="loading" wide><EditSkeleton /></Demo>
          <Demo label="error" wide><p role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-2 text-red-700">sign in first</p></Demo>
        </Section>

        <Section title="An article's form, put together" wide>
          <Demo label="article layout" wide><ArticleForm /></Demo>
        </Section>
      </div>
    </main>
  );
}

function Section({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <section>
      <h2 className="mb-3 border-b border-neutral-200 pb-1 text-lg font-semibold text-neutral-800">{title}</h2>
      <div className={`grid gap-4 ${wide ? "grid-cols-1" : "grid-cols-[repeat(auto-fill,minmax(20rem,1fr))]"}`}>{children}</div>
    </section>
  );
}

function Demo({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`rounded-md bg-neutral-0 p-4 shadow-sm ${wide ? "col-span-full" : ""}`}>
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{label}</div>
      {children}
    </div>
  );
}

function Live({ init, children }: { init: unknown; children: (v: unknown, set: (v: unknown) => void) => ReactNode }) {
  const [v, setV] = useState<unknown>(init);
  return <>{children(v, setV)}</>;
}

function UidDemo({ init, available, loaded, linked, notice, error }: { init: string; available: boolean; loaded?: string; linked?: boolean; notice?: string; error?: string }) {
  const [v, setV] = useState<string | null>(init);
  const [isLinked, setLinked] = useState(Boolean(linked));
  return (
    <UidInput
      rule={rule("slug", "uid", "Slug", { target: "title" })}
      value={v}
      onChange={setV}
      loadedValue={loaded ?? init}
      linked={isLinked}
      onUserEdit={() => setLinked(false)}
      error={error}
      notice={notice ? <span className="mt-1 block text-neutral-600">{notice}</span> : undefined}
      regenerate={async () => { await new Promise((r) => setTimeout(r, 400)); return "case-study-how-astro-content-launched"; }}
      check={async () => { await new Promise((r) => setTimeout(r, 300)); return available; }}
    />
  );
}

function DialogDemo({ kind }: { kind: "unsaved" | "shortcuts" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="rounded border border-neutral-200 px-3 py-1.5 font-semibold hover:border-neutral-500">Open</button>
      {kind === "unsaved"
        ? <UnsavedDialog open={open} onCancel={() => setOpen(false)} onConfirm={() => setOpen(false)} />
        : <ShortcutsSheet open={open} onClose={() => setOpen(false)} />}
    </>
  );
}

function PublishDialogDemo({ kind }: { kind: "unpublish" | "discard" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="rounded border border-neutral-200 px-3 py-1.5 font-semibold hover:border-neutral-500">Open</button>
      {open && (kind === "unpublish"
        ? <UnpublishDialog pending={false} error={null} onCancel={() => setOpen(false)} onConfirm={() => setOpen(false)} />
        : <DiscardDialog pending={false} error={null} onCancel={() => setOpen(false)} onConfirm={() => setOpen(false)} />)}
    </>
  );
}

function ArticleForm() {
  const t = findType("article")!;
  const [values, setValues] = useState<Record<string, unknown>>({
    title: "5 Reasons Why Your Content Needs to Go Orbital", description: null,
    slug: "5-reasons-why-your-content-needs-to-go-orbital", content: SAMPLE,
  });
  return (
    <FormGrid
      t={t}
      rules={ARTICLE_RULES}
      render={(r) => (
        <FieldFor
          rule={r}
          value={values[r.name]}
          onChange={(v) => setValues((x) => ({ ...x, [r.name]: v }))}
          error={r.name === "description" && !values.description ? "Description is required" : null}
          uid={r.kind === "uid" ? { loadedValue: String(values.slug), regenerate: async () => "5-reasons-why-your-content-needs-to-go-orbital", check: async () => true } : undefined}
        />
      )}
    />
  );
}

import { useState, type ReactNode } from "react";
import {
  EmptyHistory, HistoryHeader, HistoryNotice, PreviewPane, RestoreDialog, VersionCard, VersionsList,
} from "../components/history";
import type { Preview, VersionRow } from "../history";
import { SimpleSelect } from "../components/ui";

/*
 * Chunk 13's pieces with sample data, every state (/gallery): version cards, the Versions list
 * (loading, failed), the header with Restore enabled and disabled, the preview (changed, new
 * field, unknown fields, components, loading, failed), the restore dialog and the empty state.
 * Nothing here reads or writes the server. Spec: agents/chunks/13-content-history/mockups/history.html
 */

const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();

const V: VersionRow[] = [
  { id: "v5", status: "modified", event: "restored", taken_at: ago(2), author_name: "Edna Editor", changed_fields: "Name, Perks 2 › Text", restored_from: "v1" },
  { id: "v4", status: "modified", event: "saved", taken_at: ago(35), author_name: "Arthur Author", changed_fields: "Perks 3 › Text", restored_from: null },
  { id: "v3", status: "published", event: "published", taken_at: ago(120), author_name: "Rita Reviewer", changed_fields: null, restored_from: null },
  { id: "v2", status: "modified", event: "saved", taken_at: ago(122), author_name: "Edna Editor", changed_fields: "Name, CTA › Text, Perks 1 › Text, Perks 2 › Text, Additional perks 1 › Text, SEO › Meta title, SEO › Meta description", restored_from: null },
  { id: "v1", status: "published", event: "created", taken_at: ago(300), author_name: null, changed_fields: null, restored_from: null },
];
const DATES = Object.fromEntries(V.map((v) => [v.id, v.taken_at]));

const PREVIEW: Preview = {
  entry: { type: "plan", document_id: "doc", locale: "en", title: "Starter" },
  fields: [
    { path: "name", label: "Name", kind: "string", value: "Starter", changed: true, added: false },
    { path: "price", label: "Price", kind: "int", value: 9, changed: false, added: false },
    { path: "sub_text", label: "Sub text", kind: "string", value: "per month", changed: false, added: false },
    { path: "featured", label: "Featured", kind: "bool", value: false, changed: false, added: false },
    { path: "cta.text", label: "CTA › Text", kind: "string", value: "Buy now", changed: true, added: false },
    { path: "cta.url", label: "CTA › URL", kind: "string", value: "/pricing", changed: false, added: false },
    { path: "perks[0].text", label: "Perks 1 › Text", kind: "string", value: "Basic analytics", changed: false, added: false },
    { path: "perks[1].text", label: "Perks 2 › Text", kind: "string", value: "Standard delivery", changed: true, added: false },
    { path: "perks[2].text", label: "Perks 3 › Text", kind: "string", value: "Email support", changed: false, added: false },
  ],
  unknown: [], missing_relations: 0, missing_assets: 0, current: false,
};

const OLD: Preview = {
  ...PREVIEW,
  fields: [
    { path: "name", label: "Name", kind: "string", value: "Starter", changed: false, added: false },
    { path: "badge", label: "Badge", kind: "string", value: null, changed: false, added: true },
    { path: "dynamic_zone[0]:hero_block.heading", label: "Dynamic zone 1 (Hero) › Heading", kind: "string", value: "Launch faster", changed: false, added: false },
    { path: "dynamic_zone[0]:hero_block.ctas[0].text", label: "Dynamic zone 1 (Hero) › CTAs 1 › Text", kind: "string", value: "Get started", changed: false, added: false },
  ],
  unknown: [{ path: "legacy_label", label: "legacy_label", value: "Most popular" }],
  missing_relations: 1,
};

const LONG: Preview = {
  ...PREVIEW,
  fields: [
    { path: "title", label: "Title", kind: "string", value: "A title so long it needs to wrap or be cut: ".repeat(4), changed: true, added: false },
    { path: "content", label: "Content", kind: "blocks", value: JSON.stringify([{ type: "paragraph", children: [{ type: "text", text: "First paragraph of the article." }] }, { type: "paragraph", children: [{ type: "text", text: "Second paragraph." }] }]), changed: false, added: false },
  ],
};

export function HistorySections({ Section, Demo }: {
  Section: (p: { title: string; children: ReactNode; wide?: boolean }) => ReactNode;
  Demo: (p: { label: string; children: ReactNode; wide?: boolean }) => ReactNode;
}) {
  const none = () => undefined;
  const [selected, setSelected] = useState("v3");
  const [dialog, setDialog] = useState<null | "published" | "draft">(null);
  const picker = <SimpleSelect ariaLabel="Locale" value="en" onChange={none} options={[{ value: "en", label: "English (en)" }, { value: "fr", label: "French (fr)" }]} />;
  return (
    <Section title="Content history (chunk 13)" wide>
      <Demo label="version cards: current, selected, no author, long changed list">
        <div className="flex w-72 flex-col gap-2">
          <VersionCard v={V[0]!} current selected={false} restoredFromAt={DATES.v1} onSelect={none} />
          <VersionCard v={V[2]!} current={false} selected onSelect={none} />
          <VersionCard v={V[4]!} current={false} selected={false} onSelect={none} />
          <VersionCard v={V[3]!} current={false} selected={false} onSelect={none} />
          <VersionCard v={{ ...V[3]!, status: null }} current={false} selected={false} onSelect={none} />
        </div>
      </Demo>
      <Demo label="Versions list (click a card)">
        <div className="w-72"><VersionsList rows={V} loading={false} selectedId={selected} newestId="v5" restoredDates={DATES} onSelect={setSelected} onMore={none} /></div>
      </Demo>
      <Demo label="Versions list: loading / couldn't load">
        <div className="flex w-72 flex-col gap-6">
          <VersionsList rows={[]} loading selectedId={null} newestId={null} restoredDates={{}} onSelect={none} />
          <VersionsList rows={[]} loading={false} selectedId={null} newestId={null} restoredDates={{}} onSelect={none} error="connection lost" onRetry={none} />
        </div>
      </Demo>
      <Demo label="header: Restore enabled / current version / may not change" wide>
        <div className="flex flex-col gap-6">
          <HistoryHeader title="17 Dec 2026, 11:42" subtitle="Starter (Plan), in English (en)" onBack={none} picker={picker} restore={{ disabled: false, onRestore: () => setDialog("published") }} />
          <HistoryHeader title="17 Dec 2026, 14:05" subtitle="Starter (Plan), in English (en)" onBack={none} picker={picker} restore={{ disabled: true, hint: "This is the current version", onRestore: none }} />
          <HistoryHeader title="17 Dec 2026, 11:42" subtitle="Starter (Plan), in English (en)" onBack={none} restore={{ disabled: true, hint: "You can't change this entry", onRestore: none }} />
        </div>
      </Demo>
      <Demo label="preview: changed fields and components">
        <div className="w-[34rem]"><PreviewPane preview={PREVIEW} loading={false} error={null} /></div>
      </Demo>
      <Demo label="preview: current version">
        <div className="w-[34rem]"><PreviewPane preview={{ ...PREVIEW, current: true }} loading={false} error={null} notice={<HistoryNotice>This is the current version.</HistoryNotice>} /></div>
      </Demo>
      <Demo label="preview: new field, unknown fields, dynamic zone, missing relation">
        <div className="w-[34rem]"><PreviewPane preview={OLD} loading={false} error={null} /></div>
      </Demo>
      <Demo label="preview: long text, rich text">
        <div className="w-[34rem]"><PreviewPane preview={LONG} loading={false} error={null} /></div>
      </Demo>
      <Demo label="preview: version no longer kept / loading / couldn't show">
        <div className="flex w-[34rem] flex-col gap-6">
          <PreviewPane preview={PREVIEW} loading={false} error={null} notice={<HistoryNotice tone="warn">That version is no longer kept. Showing the current one.</HistoryNotice>} />
          <PreviewPane preview={null} loading error={null} />
          <PreviewPane preview={null} loading={false} error="connection lost" onRetry={none} />
        </div>
      </Demo>
      <Demo label="restore dialog (published / never published)">
        <div className="flex gap-2">
          <button type="button" className="rounded border border-neutral-200 px-3 py-1" onClick={() => setDialog("published")}>Open (published)</button>
          <button type="button" className="rounded border border-neutral-200 px-3 py-1" onClick={() => setDialog("draft")}>Open (draft)</button>
        </div>
        {dialog && <RestoreDialog published={dialog === "published"} pending={false} onCancel={() => setDialog(null)} onConfirm={() => setDialog(null)} />}
      </Demo>
      <Demo label="no versions yet" wide>
        <EmptyHistory onBack={none} />
      </Demo>
    </Section>
  );
}

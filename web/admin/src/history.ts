import type { ContentType } from "./contentTypes";
import type { useDb } from "./db";

/**
 * After a Save that wrote the entry or its components: ask the server to record a history
 * version (snapshot_version: idempotent, a person's saves within 10 s merge). Not awaited and
 * best effort (Q5): the save stands without it, a failure goes to the console only, and the
 * next successful snapshot records the tree as it is then. Spec: notes/snapshots.md ("The web").
 */
export function recordVersion(db: ReturnType<typeof useDb>, type: string, documentId: string, locale?: string | null) {
  void db.run.snapshot_version.start({ type, document_id: documentId, ...(locale ? { locale } : {}) }).done.then(
    (o) => { if (!o.ok) console.warn(`Content history: no version recorded (${o.error.message})`); },
    (e: unknown) => console.warn("Content history: no version recorded", e),
  );
}

/*
 * Content history (chunk 13): what the History page reads and how it words it. The versions
 * come from the `history_versions` entity (no snapshot data); one version's fields come from
 * the `version_preview` action. Spec: agents/chunks/13-content-history/notes/history-page.md
 */

export type VersionEvent = "created" | "saved" | "published" | "unpublished" | "discarded" | "restored";

/** One card of the Versions list (a `history_versions` record, as data). */
export type VersionRow = {
  id: string;
  status: string | null;
  event: string | null;
  taken_at: string | null;
  author_name: string | null;
  changed_fields: string | null;
  restored_from: string | null;
};

/** A relation item (kind `relation`) carries its target type and the target's `title` (chunk 03):
 *  "Untitled" when it has none, "(deleted)" when it no longer exists in the version's locale. */
export type PreviewField = {
  path: string; label: string; kind: string; value: unknown; changed: boolean; added: boolean;
  target?: string | null; title?: string | null;
};

/** "1 related entry no longer exists", "3 related entries no longer exist": a version's relations that can't come back. */
export function missingRelationsText(n: number): string {
  return n === 1 ? "1 related entry no longer exists" : `${n} related entries no longer exist`;
}
export type UnknownField = { path: string; label: string; value: unknown };

/** version_preview's answer. */
export type Preview = {
  entry: { type: string; document_id: string; locale: string | null; title: string };
  fields: PreviewField[];
  unknown: UnknownField[];
  missing_relations: number;
  missing_assets: number;
  current: boolean;
};

/** The refusal version_preview and restore_version give for a version that is gone or hidden. */
export const GONE = "This version no longer exists";

/** `…/:documentId/history?locale=&version=` (single types: `/single-types/:type/history`). */
export function historyPath(t: ContentType, documentId: string, locale: string, version?: string | null) {
  const q = new URLSearchParams();
  if (t.localized) q.set("locale", locale);
  if (version) q.set("version", version);
  const qs = q.toString();
  const base = t.kind === "single"
    ? `/content-manager/single-types/${t.key}/history`
    : `/content-manager/collection-types/${t.key}/${documentId}/history`;
  return qs ? `${base}?${qs}` : base;
}

const SINGULAR: Record<string, string> = {
  article: "Article", category: "Category", faq: "FAQ", logo: "Logo", page: "Page", plan: "Plan", product: "Product",
  redirection: "Redirection", testimonial: "Testimonial",
};

/** "Starter (Plan), in English (en)"; a single type: "Global, in English (en)". */
export function historySubtitle(t: ContentType, title: string, localeName: string | null): string {
  const what = t.kind === "single" ? t.displayName : `${title} (${SINGULAR[t.key] ?? t.displayName})`;
  return localeName ? `${what}, in ${localeName}` : what;
}

const long = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const brief = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** "17 Dec 2026, 14:05": a version's title and card heading. */
export function versionDate(iso: string | null | undefined): string {
  return iso ? long.format(new Date(iso)) : "";
}

/** "17 Dec, 09:10": the date a "Restored from" line names. */
export function briefDate(iso: string | null | undefined): string {
  return iso ? brief.format(new Date(iso)) : "";
}

/** What made the version, in words (Q3: what happened, not where it came from). */
export function eventText(event: string | null, restoredFromAt?: string | null): string {
  switch (event) {
    case "created": return "Created";
    case "saved": return "Saved";
    case "published": return "Published";
    case "unpublished": return "Unpublished";
    case "discarded": return "Discarded changes";
    case "restored": return restoredFromAt ? `Restored from ${briefDate(restoredFromAt)}` : "Restored an earlier version";
    default: return "";
  }
}

/** One item of a component or zone section: its fields, labelled without the section's prefix. */
export type PreviewItem = { key: string; label: string; fields: (PreviewField & { short: string })[] };
/** The preview grouped as the edit form shows it: plain fields, then a section per component field. */
export type PreviewSection =
  | { kind: "field"; field: PreviewField }
  | { kind: "group"; key: string; label: string; items: PreviewItem[] };

/**
 * Groups the preview's flat fields by the path's first segment (`seo`, `perks[1]`,
 * `dynamic_zone[0]:hero_block`): a top-level field stays alone; the rest go into one section per
 * component field (`perks`), one item per row (`perks[1]`), in the order the server sent them.
 */
export function groupPreview(fields: readonly PreviewField[]): PreviewSection[] {
  const out: PreviewSection[] = [];
  const groups = new Map<string, Extract<PreviewSection, { kind: "group" }>>();
  for (const f of fields) {
    const dot = f.path.indexOf(".");
    if (dot < 0) { out.push({ kind: "field", field: f }); continue; }
    const seg = f.path.slice(0, dot);
    const name = seg.replace(/[[:].*$/, "");
    const parts = f.label.split(" › ");
    const head = parts[0] ?? name;
    const listed = /\[\d+\]/.test(seg);
    const m = listed ? /^(.*) (\d+(?: \(.*\))?)$/.exec(head) : null;
    const sectionLabel = m ? m[1]! : head;
    const itemLabel = m ? m[2]! : "";
    let g = groups.get(name);
    if (!g) {
      g = { kind: "group", key: name, label: sectionLabel, items: [] };
      groups.set(name, g);
      out.push(g);
    }
    let item = g.items.find((i) => i.key === seg);
    if (!item) {
      item = { key: seg, label: itemLabel, fields: [] };
      g.items.push(item);
    }
    item.fields.push({ ...f, short: parts.slice(1).join(" › ") || head });
  }
  return out;
}

/** A stored value as the read-only form shows it. Rich text (Blocks JSON) reads as its text. */
export function displayValue(kind: string, value: unknown, title?: string | null): string {
  if (value === null || value === undefined || value === "") return "";
  // A relation shows its target's title, not the document id it stores (chunk 03).
  if (kind === "relation" && title) return title;
  if (kind === "bool") return value === true ? "true" : "false";
  if (kind === "blocks") return blocksText(String(value));
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** The text of a Blocks JSON value, paragraphs on their own lines. */
export function blocksText(json: string): string {
  try {
    const walk = (n: unknown): string => {
      if (!n || typeof n !== "object") return "";
      const node = n as { text?: unknown; children?: unknown[] };
      if (typeof node.text === "string") return node.text;
      return Array.isArray(node.children) ? node.children.map(walk).join("") : "";
    };
    const blocks = JSON.parse(json) as unknown[];
    return Array.isArray(blocks) ? blocks.map(walk).filter(Boolean).join("\n") : json;
  } catch {
    return json;
  }
}

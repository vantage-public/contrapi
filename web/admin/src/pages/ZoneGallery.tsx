import { useMemo, useState, type ReactNode } from "react";
import { ComponentDraft, ROOT, listKey, type ComponentRule, type RowModel, type Writer, type ZoneRule } from "../components/edit/componentDraft";
import { ComponentsProvider, useDraftVersion } from "../components/edit/components";
import { BlockPicker, DynamicZoneField } from "../components/edit/dynamicZone";
import type { FieldRule, ZoneComponent } from "../components/edit/fields";
import { cachedRules, primeRules } from "../components/edit/hooks";

/*
 * The gallery's dynamic zone (chunk 05, web-zone.md "Gallery"): the zone empty, with the picker
 * open, Home's eight blocks, one open with nested cards, a block with an error, a published
 * (read-only) zone, an article zone whose picker has two components, and a block whose content
 * row is missing. Sample rows only; the rules are what describe_fields sends
 * (lib/content.rhai component_fields, form_fields).
 */

const f = (name: string, kind: FieldRule["kind"], label: string, extra: Partial<FieldRule> = {}): FieldRule => ({
  name, kind, label, required: false, max_length: kind === "string" ? 255 : null, min_length: null,
  target: null, default: null, hint: null, ...extra,
});
const comp = (name: string, label: string, component: string, single: boolean, entity: string, column: string, main: string | null): ComponentRule => ({
  ...f(name, "component", label, { max_length: null }), kind: "component", component, single, entity, column, main_field: main,
});
const SPAN = f("span", "enum", "Span", { values: ["one", "two", "three"], max_length: null });
const TARGETS = ["_blank", "_self", "_parent", "_top"];
const HEAD = [f("heading", "string", "Heading"), f("sub_heading", "string", "Sub heading")];
const CTAS = (col: string) => comp("ctas", "CTAs", "button", false, "buttons", col, "text");

const RULES: Record<string, FieldRule[]> = {
  button: [f("text", "string", "Text"), f("url", "string", "URL"), f("target", "enum", "Target", { values: TARGETS, max_length: null }),
    f("variant", "enum", "Variant", { values: ["simple", "outline", "primary", "muted"], default: "primary", max_length: null })],
  hero_block: [CTAS("hero_block_id"), ...HEAD],
  cta_block: [...HEAD, CTAS("cta_block_id")],
  features_block: [...HEAD,
    comp("globe_card", "Globe card", "globe_card", true, "globe_cards", "features_block_id", "title"),
    comp("ray_card", "Ray card", "ray_card", true, "ray_cards", "features_block_id", "title"),
    comp("graph_card", "Graph card", "graph_card", true, "graph_cards", "features_block_id", "title"),
    comp("social_media_card", "Social media card", "social_media_card", true, "social_media_cards", "features_block_id", "title")],
  globe_card: [f("title", "string", "Title"), f("description", "string", "Description"), SPAN],
  ray_card: [f("title", "string", "Title"), f("description", "string", "Description"), SPAN,
    comp("before_ray_items", "Before ray items", "ray_items", true, "ray_items", "ray_card_before_ray_items_id", "item_1"),
    comp("after_ray_items", "After ray items", "ray_items", true, "ray_items", "ray_card_after_ray_items_id", "item_1")],
  graph_card: [f("title", "string", "Title"), f("description", "string", "Description"), f("highlighted_text", "string", "Highlighted text"), SPAN,
    comp("top_items", "Top items", "graph_top_item", false, "graph_top_items", "graph_card_id", "number")],
  social_media_card: [f("title", "string", "Title"), f("description", "string", "Description"), SPAN],
  ray_items: [f("item_1", "string", "Item 1"), f("item_2", "string", "Item 2"), f("item_3", "string", "Item 3")],
  graph_top_item: [f("number", "string", "Number"), f("text", "string", "Text")],
  how_it_works_block: [...HEAD, comp("steps", "Steps", "step", false, "steps", "how_it_works_block_id", "title")],
  step: [f("title", "string", "Title"), f("description", "string", "Description")],
  launches_block: [...HEAD, comp("launches", "Launches", "launch", false, "launches", "launches_block_id", "mission_number")],
  launch: [f("mission_number", "string", "Mission number"), f("title", "string", "Title"), f("description", "string", "Description")],
  testimonials_block: HEAD, brands_block: HEAD, pricing_block: HEAD, faq_block: HEAD,
  related_articles_block: HEAD, related_products_block: HEAD,
};
// The sample rules go into the shared cache only once the gallery draws: primed when this module
// loaded, they hid the server's own rules from the edit view (chunk 03's relation fields).
const primeSampleRules = () => { for (const [k, r] of Object.entries(RULES)) if (!cachedRules(k)) primeRules(k, r); };

const zc = (key: string, label: string, icon: string): ZoneComponent => ({
  key, label, icon, category: "Dynamic zone", entity: `${key}s`, main_field: "heading",
});
const PAGE_COMPONENTS = [
  zc("hero_block", "Hero", "LayoutTemplate"), zc("features_block", "Features", "List"), zc("testimonials_block", "Testimonials", "Smile"),
  zc("how_it_works_block", "How it works", "CircleHelp"), zc("brands_block", "Brands", "List"), zc("pricing_block", "Pricing", "ShoppingCart"),
  zc("launches_block", "Launches", "Rocket"), zc("cta_block", "CTA", "MousePointerClick"), zc("form_section_block", "Form next to section", "BookOpen"),
  zc("faq_block", "FAQ", "CircleHelp"),
];
const zone = (column: string, components: ZoneComponent[]): ZoneRule => ({
  ...f("dynamic_zone", "dynamic_zone", "Dynamic zone", { max_length: null }), kind: "dynamic_zone", entity: "blocks", column, components,
});
const PAGE_ZONE = zone("page_id", PAGE_COMPONENTS);
const ARTICLE_ZONE = zone("article_id", [zc("related_articles_block", "Related articles", "List"), zc("cta_block", "CTA", "MousePointerClick")]);

/** Home's eight blocks as the seed has them: [block id, component, heading]. */
const HOME: [string, string, string][] = [
  ["b1", "hero_block", "Launch your content into orbit"], ["b2", "features_block", "Features that launch you further"],
  ["b3", "testimonials_block", "Trusted by mission control"], ["b4", "how_it_works_block", "How it works"],
  ["b5", "brands_block", "Brands that fly with us"], ["b6", "pricing_block", "Simple pricing"],
  ["b7", "launches_block", "Recent launches"], ["b8", "cta_block", "Ready for lift-off?"],
];

type Lists = [string, string, string, RowModel[]][];

/** A sample draft: the zone's blocks, each block's content row, and nested lists. */
function useZone(z: ZoneRule, blocks: [string, string, string | null][], nested: Lists = [], setup?: (d: ComponentDraft) => void) {
  return useMemo(() => {
    primeSampleRules();
    const d = new ComponentDraft(cachedRules);
    d.registerZone(z);
    d.setLive(listKey(ROOT, z.name), "block", z.entity, blocks.map(([id, component], i) => ({ id, position: i + 1, component })));
    for (const [id, component, heading] of blocks) {
      d.setLive(listKey(id, component), component, `${component}s`, heading === null ? [] : [{ id: `${id}-c`, block_id: id, position: 1, heading, sub_heading: null }]);
    }
    for (const [parent, field, table, rows] of nested) d.setLive(listKey(parent, field), table, `${table}s`, rows);
    setup?.(d);
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

function Sample({ draft, readOnly, children }: { draft: ComponentDraft; readOnly?: boolean; children: ReactNode }) {
  return <ComponentsProvider draft={draft} readOnly={readOnly} live={false}>{children}</ComponentsProvider>;
}

/** Save against a stand-in API: any block of a component outside the zone is refused, as the hook does. */
function SaveBar({ draft, allowed }: { draft: ComponentDraft; allowed: string[] }) {
  useDraftVersion(draft);
  const [said, setSaid] = useState<string | null>(null);
  const writer: Writer = {
    create: async (entity, v) => entity === "blocks" && !allowed.includes(String(v.component))
      ? { ok: false, error: { message: `${String(v.component)} isn't one of this dynamic zone's components` } }
      : { ok: true, value: { id: `saved:${Math.random().toString(36).slice(2, 8)}` } },
    patch: async () => ({ ok: true }),
    remove: async () => ({ ok: true }),
    children: async () => [],
  };
  return (
    <div className="mt-3 flex items-center gap-3 text-xs">
      <button type="button" disabled={!draft.isDirty}
        onClick={async () => {
          const out = await draft.save("1", writer);
          setSaid(out.ok ? `Saved (${out.wrote} writes)` : `${out.wrote} saved, ${out.failed} refused: ${out.message}`);
        }}
        className="rounded bg-primary-600 px-3 py-1.5 font-semibold text-white disabled:bg-neutral-150 disabled:text-neutral-500">
        Save (sample)
      </button>
      <button type="button" onClick={() => { draft.revert(); setSaid(null); }} className="text-primary-600 hover:underline">Revert</button>
      {said && <span className="text-neutral-600">{said}</span>}
    </div>
  );
}

export function ZoneSections({ Section, Demo }: {
  Section: (p: { title: string; children: ReactNode; wide?: boolean }) => ReactNode;
  Demo: (p: { label: string; children: ReactNode; wide?: boolean }) => ReactNode;
}) {
  return (
    <Section title="Dynamic zone (chunk 05)" wide>
      <Demo label="empty zone (a page without blocks)" wide><EmptyZone /></Demo>
      <Demo label="the picker: Pick one component (a page's ten)" wide><PickerOpen /></Demo>
      <Demo label="Home's eight blocks, collapsed; drag, keyboard, Move up / down when narrow, More actions" wide><HomeZone /></Demo>
      <Demo label="a Features block open, with its nested cards" wide><FeaturesOpen /></Demo>
      <Demo label="a block with an error (opened by the refused save)" wide><ErrorBlock /></Demo>
      <Demo label="read-only (published row, or an author on someone else's entry)" wide><ReadOnlyZone /></Demo>
      <Demo label="an article's zone: the picker has two components" wide><ArticleZone /></Demo>
      <Demo label="a block whose content row is missing: its fields read empty" wide><MissingContent /></Demo>
    </Section>
  );
}

const EmptyZone = () => {
  const d = useZone(PAGE_ZONE, []);
  return <Sample draft={d}><DynamicZoneField rule={PAGE_ZONE} parentKey={ROOT} parentId="1" /><SaveBar draft={d} allowed={PAGE_COMPONENTS.map((c) => c.key)} /></Sample>;
};
const PickerOpen = () => <BlockPicker components={PAGE_COMPONENTS} onPick={() => undefined} autoFocus={false} />;
const HomeZone = () => {
  const d = useZone(PAGE_ZONE, HOME);
  return <Sample draft={d}><DynamicZoneField rule={PAGE_ZONE} parentKey={ROOT} parentId="1" /><SaveBar draft={d} allowed={PAGE_COMPONENTS.map((c) => c.key)} /></Sample>;
};
const FEATURES: Lists = [
  ["b2-c", "globe_card", "globe_card", [{ id: "g1", position: 1, title: "Global reach", description: "Content delivered from 300 edge locations.", span: "two" }]],
  ["b2-c", "ray_card", "ray_card", [{ id: "r1", position: 1, title: "Deploy in seconds", description: "Push and it's live.", span: "one" }]],
  ["b2-c", "graph_card", "graph_card", [{ id: "gc1", position: 1, title: "Analytics", description: "Know what lands.", highlighted_text: "+42%", span: "two" }]],
  ["b2-c", "social_media_card", "social_media_card", []],
  ["r1", "before_ray_items", "ray_items", [{ id: "ri1", position: 1, item_1: "Build", item_2: "Test", item_3: "Ship" }]],
  ["r1", "after_ray_items", "ray_items", []],
  ["gc1", "top_items", "graph_top_item", [{ id: "t1", position: 1, number: "99%", text: "Uptime" }, { id: "t2", position: 2, number: "12ms", text: "Latency" }]],
];
const FeaturesOpen = () => {
  const d = useZone(PAGE_ZONE, [HOME[1]!], FEATURES);
  return <Sample draft={d}><DynamicZoneField rule={PAGE_ZONE} parentKey={ROOT} parentId="1" initialOpen={["b2"]} /><SaveBar draft={d} allowed={PAGE_COMPONENTS.map((c) => c.key)} /></Sample>;
};
const ErrorBlock = () => {
  const d = useZone(PAGE_ZONE, HOME.slice(0, 2), [], (dr) => {
    const k = dr.addBlock(ROOT, PAGE_ZONE, "faq_block");
    dr.set(dr.blockContentKey(k)!, "heading", "x".repeat(260));
    dr.check(true);
  });
  return <Sample draft={d}><DynamicZoneField rule={PAGE_ZONE} parentKey={ROOT} parentId="1" /><SaveBar draft={d} allowed={PAGE_COMPONENTS.map((c) => c.key)} /></Sample>;
};
const ReadOnlyZone = () => {
  const d = useZone(PAGE_ZONE, HOME.slice(0, 3));
  return <Sample draft={d} readOnly><DynamicZoneField rule={PAGE_ZONE} parentKey={ROOT} parentId="1" initialOpen={["b1"]} /></Sample>;
};
const ArticleZone = () => {
  const d = useZone(ARTICLE_ZONE, [["a1", "related_articles_block", "Read more"]]);
  return <Sample draft={d}><DynamicZoneField rule={ARTICLE_ZONE} parentKey={ROOT} parentId="1" /><SaveBar draft={d} allowed={ARTICLE_ZONE.components.map((c) => c.key)} /></Sample>;
};
const MissingContent = () => {
  const d = useZone(PAGE_ZONE, [["m1", "cta_block", null]]);
  return <Sample draft={d}><DynamicZoneField rule={PAGE_ZONE} parentKey={ROOT} parentId="1" /><SaveBar draft={d} allowed={PAGE_COMPONENTS.map((c) => c.key)} /></Sample>;
};

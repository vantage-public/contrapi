import { useMemo, useState, type ReactNode } from "react";
import { ComponentDraft, ROOT, listKey, type ComponentRule, type RowModel, type Writer } from "../components/edit/componentDraft";
import { ComponentArea, ComponentsProvider, RepeatableField, ComponentField, useDraftVersion } from "../components/edit/components";
import type { FieldRule } from "../components/edit/fields";
import { cachedRules, primeRules } from "../components/edit/hooks";

/*
 * The gallery's component fields (chunk 04, web-form.md "Gallery"): single and repeatable,
 * nested, in every state, on sample rows (no server rows). The rules are what describe_fields
 * sends for each component table (lib/content.rhai component_fields).
 */

const f = (name: string, kind: FieldRule["kind"], label: string, extra: Partial<FieldRule> = {}): FieldRule => ({
  name, kind, label, required: false, max_length: kind === "string" ? 255 : null, min_length: null,
  target: null, default: null, hint: null, ...extra,
});
const TARGETS = ["_blank", "_self", "_parent", "_top"];
const comp = (name: string, label: string, component: string, single: boolean, entity: string, column: string, main: string | null): ComponentRule => ({
  ...f(name, "component", label, { max_length: null }), kind: "component", component, single, entity, column, main_field: main,
});

const RULES: Record<string, FieldRule[]> = {
  perk: [f("text", "string", "Text")],
  link: [f("text", "string", "Text"), f("url", "string", "URL"), f("target", "enum", "Target", { values: TARGETS, max_length: null })],
  button: [f("text", "string", "Text"), f("url", "string", "URL"), f("target", "enum", "Target", { values: TARGETS, max_length: null }),
    f("variant", "enum", "Variant", { values: ["simple", "outline", "primary", "muted"], default: "primary", max_length: null })],
  person: [f("firstname", "string", "First name"), f("lastname", "string", "Last name"), f("job", "string", "Job")],
  seo: [f("meta_title", "string", "Meta title", { required: true, max_length: 60 }), f("meta_description", "string", "Meta description", { required: true, min_length: 50 }),
    f("keywords", "text", "Keywords"), f("meta_robots", "string", "Meta robots"), f("structured_data", "json", "Structured data"),
    f("meta_viewport", "string", "Meta viewport"), f("canonical_url", "string", "Canonical URL")],
  navbar: [comp("left_navbar_items", "Left navbar items", "link", false, "links", "navbar_left_navbar_items_id", "text"),
    comp("right_navbar_items", "Right navbar items", "link", false, "links", "navbar_right_navbar_items_id", "text")],
  footer: [f("description", "string", "Description"), f("copyright", "string", "Copyright"),
    f("designed_developed_by", "string", "Designed and developed by"), f("built_with", "string", "Built with"),
    comp("internal_links", "Internal links", "link", false, "links", "footer_internal_links_id", "text"),
    comp("policy_links", "Policy links", "link", false, "links", "footer_policy_links_id", "text"),
    comp("social_media_links", "Social media links", "link", false, "links", "footer_social_media_links_id", "text")],
};
// The sample rules go into the shared cache only once the gallery draws: primed when this module
// loaded, they hid the server's own rules from the edit view (chunk 03's navbar and footer logo).
const primeSampleRules = () => { for (const [k, r] of Object.entries(RULES)) if (!cachedRules(k)) primeRules(k, r); };

const PERKS = comp("perks", "Perks", "perk", false, "perks", "plan_perks_id", "text");
const CTA = comp("cta", "CTA", "button", true, "buttons", "plan_id", "text");
const SEO = comp("seo", "SEO", "seo", true, "seos", "blog_page_id", "meta_title");
const USER = comp("user", "User", "person", true, "people", "testimonial_id", "firstname");
const NAVBAR = comp("navbar", "Navbar", "navbar", true, "navbars", "global_id", null);
const FOOTER = comp("footer", "Footer", "footer", true, "footers", "global_id", "description");

const rows = (prefix: string, items: Record<string, unknown>[]): RowModel[] =>
  items.map((r, i) => ({ id: `${prefix}:${i + 1}`, position: i + 1, ...r }));
const PRO_PERKS = rows("perk", [
  { text: "Launch up to 10,000 content items" }, { text: "Advanced Mission Control Dashboard" }, { text: "Priority Delivery" },
  { text: "Advanced analytics" }, { text: "Team collaboration" }, { text: "24/7 support" },
]);

/** A sample draft: `lists` are [parent key, rule, rows] as the server would send them. */
function useSample(lists: [string, ComponentRule, RowModel[]][], setup?: (d: ComponentDraft) => void) {
  return useMemo(() => {
    primeSampleRules();
    const d = new ComponentDraft(cachedRules);
    for (const [parent, rule, rs] of lists) d.setLive(listKey(parent, rule.name), rule.component, rule.entity, rs);
    setup?.(d);
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

function Sample({ draft, readOnly, children }: { draft: ComponentDraft; readOnly?: boolean; children: ReactNode }) {
  return <ComponentsProvider draft={draft} readOnly={readOnly} live={false}>{children}</ComponentsProvider>;
}

/** Save against a stand-in API that refuses any text containing "refuse", to show a refused write. */
function SaveBar({ draft }: { draft: ComponentDraft }) {
  useDraftVersion(draft);
  const [said, setSaid] = useState<string | null>(null);
  const writer: Writer = {
    create: async (_e, v) => String(v.text ?? "").includes("refuse")
      ? { ok: false, error: { message: "Text isn't allowed here (sample refusal)" } }
      : { ok: true, value: { id: `saved:${Math.random().toString(36).slice(2, 8)}` } },
    patch: async (_m, v) => String(v.text ?? "").includes("refuse")
      ? { ok: false, error: { message: "Text isn't allowed here (sample refusal)" } } : { ok: true },
    remove: async () => ({ ok: true }),
    children: async () => [],
  };
  return (
    <div className="mt-3 flex items-center gap-3 text-xs">
      <button type="button" disabled={!draft.isDirty}
        onClick={async () => {
          if (draft.check(true) > 0) { setSaid("There are validation errors"); return; }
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

export function ComponentSections({ Section, Demo }: {
  Section: (p: { title: string; children: ReactNode; wide?: boolean }) => ReactNode;
  Demo: (p: { label: string; children: ReactNode; wide?: boolean }) => ReactNode;
}) {
  return (
    <>
      <Section title="Repeatable component (Perks)">
        <Demo label="empty"><EmptyPerks /></Demo>
        <Demo label="one"><OnePerk /></Demo>
        <Demo label="many (Pro's six); drag, keyboard, or Move up / down when narrow"><ManyPerks /></Demo>
        <Demo label="long main field"><LongPerk /></Demo>
        <Demo label="an item with an error"><ErrorLinks /></Demo>
        <Demo label="loading"><LoadingPerks /></Demo>
        <Demo label="read-only (published row)"><ReadOnlyPerks /></Demo>
        <Demo label="save: one write refused, the rest saved"><RefusedSave /></Demo>
      </Section>
      <Section title="Single component (CTA, SEO, User)">
        <Demo label="empty: click to add"><EmptyCta /></Demo>
        <Demo label="set (Remove in the label row)"><SetCta /></Demo>
        <Demo label="SEO with errors (no draft & publish)" wide><SeoErrors /></Demo>
        <Demo label="User with a media placeholder"><SetUser /></Demo>
        <Demo label="loading"><LoadingCta /></Demo>
      </Section>
      <Section title="Nested components (Global's navbar and footer)" wide>
        <Demo label="navbar → left and right links" wide><NavbarDemo /></Demo>
        <Demo label="footer → three link lists" wide><FooterDemo /></Demo>
        <Demo label="empty navbar, then add one with links (all new until Save)" wide><EmptyNavbar /></Demo>
      </Section>
    </>
  );
}

const EmptyPerks = () => { const d = useSample([[ROOT, PERKS, []]]); return <Sample draft={d}><ComponentArea rule={PERKS} parentKey={ROOT} parentId="1" /></Sample>; };
const OnePerk = () => { const d = useSample([[ROOT, PERKS, PRO_PERKS.slice(0, 1)]]); return <Sample draft={d}><ComponentArea rule={PERKS} parentKey={ROOT} parentId="1" /></Sample>; };
const ManyPerks = () => { const d = useSample([[ROOT, PERKS, PRO_PERKS]]); return <Sample draft={d}><ComponentArea rule={PERKS} parentKey={ROOT} parentId="1" /><SaveBar draft={d} /></Sample>; };
const LongPerk = () => {
  const d = useSample([[ROOT, PERKS, rows("perk", [{ text: "Unlimited content items across every locale, with scheduled publishing, review workflows and a dedicated launch engineer on call" }, { text: "Short" }])]]);
  return <Sample draft={d}><ComponentArea rule={PERKS} parentKey={ROOT} parentId="1" /></Sample>;
};
const LINKS = comp("links", "Links", "link", false, "links", "footer_internal_links_id", "text");
const ErrorLinks = () => {
  const d = useSample([[ROOT, LINKS, rows("link", [{ text: "Pricing", url: "/pricing" }, { text: "x".repeat(260), url: "/long" }])]], (dr) => dr.check(true));
  return <Sample draft={d}><ComponentArea rule={LINKS} parentKey={ROOT} parentId="1" /></Sample>;
};
const LoadingPerks = () => { const d = useSample([]); return <Sample draft={d}><RepeatableField rule={PERKS} parentKey={ROOT} loadable /></Sample>; };
const ReadOnlyPerks = () => { const d = useSample([[ROOT, PERKS, PRO_PERKS.slice(0, 3)]]); return <Sample draft={d} readOnly><ComponentArea rule={PERKS} parentKey={ROOT} parentId="1" /></Sample>; };
const RefusedSave = () => {
  const d = useSample([[ROOT, PERKS, PRO_PERKS.slice(0, 2)]], (dr) => {
    const a = dr.add(ROOT, PERKS); dr.set(a, "text", "A perk that saves");
    const b = dr.add(ROOT, PERKS); dr.set(b, "text", "please refuse me");
  });
  return <Sample draft={d}><ComponentArea rule={PERKS} parentKey={ROOT} parentId="1" /><SaveBar draft={d} /></Sample>;
};
const EmptyCta = () => { const d = useSample([[ROOT, CTA, []]]); return <Sample draft={d}><ComponentArea rule={CTA} parentKey={ROOT} parentId="1" /></Sample>; };
const SetCta = () => {
  const d = useSample([[ROOT, CTA, rows("button", [{ text: "Get Started", url: "/sign-up", variant: "primary", target: null }])]]);
  return <Sample draft={d}><ComponentArea rule={CTA} parentKey={ROOT} parentId="1" /><SaveBar draft={d} /></Sample>;
};
const SeoErrors = () => {
  const d = useSample([[ROOT, SEO, rows("seo", [{ meta_title: null, meta_description: "Too short", structured_data: "{ \"@type\": " }])]], (dr) => dr.check(false));
  return <Sample draft={d}><ComponentArea rule={SEO} parentKey={ROOT} parentId="1" /></Sample>;
};
const SetUser = () => {
  const d = useSample([[ROOT, USER, rows("person", [{ firstname: "Jane", lastname: "Doe", job: "Content Manager" }])]]);
  return <Sample draft={d}><ComponentArea rule={USER} parentKey={ROOT} parentId="1" /></Sample>;
};
const LoadingCta = () => { const d = useSample([]); return <Sample draft={d}><ComponentField rule={CTA} parentKey={ROOT} loadable /></Sample>; };
const NAV_ROWS = rows("navbar", [{}]);
const NavbarDemo = () => {
  const d = useSample([
    [ROOT, NAVBAR, NAV_ROWS],
    ["navbar:1", RULES.navbar![0] as ComponentRule, rows("link-l", [{ text: "Pricing", url: "/pricing" }, { text: "Blog", url: "/blog" }, { text: "Products", url: "/products" }])],
    ["navbar:1", RULES.navbar![1] as ComponentRule, rows("link-r", [{ text: "Login", url: "/login" }])],
  ]);
  return <Sample draft={d}><ComponentArea rule={NAVBAR} parentKey={ROOT} parentId="1" /><SaveBar draft={d} /></Sample>;
};
const FooterDemo = () => {
  const d = useSample([
    [ROOT, FOOTER, rows("footer", [{ description: "LaunchPad is a rapid content delivery platform.", copyright: "Copyright © 2024 Strapi INC", designed_developed_by: "Designed and Developed by Strapi & Aceternity", built_with: "built with Strapi, Next.js and Tailwind CSS" }])],
    ["footer:1", RULES.footer![4] as ComponentRule, rows("link-i", [{ text: "Pricing", url: "/pricing" }, { text: "Blog", url: "/blog" }])],
    ["footer:1", RULES.footer![5] as ComponentRule, rows("link-p", [{ text: "Privacy Policy", url: "/privacy" }, { text: "Terms", url: "/terms" }])],
    ["footer:1", RULES.footer![6] as ComponentRule, []],
  ]);
  return <Sample draft={d}><ComponentArea rule={FOOTER} parentKey={ROOT} parentId="1" /></Sample>;
};
const EmptyNavbar = () => { const d = useSample([[ROOT, NAVBAR, []]]); return <Sample draft={d}><ComponentArea rule={NAVBAR} parentKey={ROOT} parentId="1" /><SaveBar draft={d} /></Sample>; };

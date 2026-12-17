import { describe, expect, it } from "vitest";
import { ComponentDraft, ROOT, listKey, type ComponentRule, type RowModel, type Writer } from "../src/components/edit/componentDraft";
import type { FieldRule } from "../src/components/edit/fields";

/* The component form state and its Save (agents/chunks/04-components/notes/web-form.md). */

const f = (name: string, kind: FieldRule["kind"], label: string, extra: Partial<FieldRule> = {}): FieldRule => ({
  name, kind, label, required: false, max_length: kind === "string" ? 255 : null, min_length: null,
  target: null, default: null, hint: null, ...extra,
});
const comp = (name: string, component: string, single: boolean, entity: string, column: string): ComponentRule => ({
  ...f(name, "component", name), kind: "component", component, single, entity, column, main_field: "text",
});
const PERKS = comp("perks", "perk", false, "perks", "plan_perks_id");
const NAVBAR = comp("navbar", "navbar", true, "navbars", "global_id");
const LEFT = comp("left_navbar_items", "link", false, "links", "navbar_left_navbar_items_id");
const RULES: Record<string, FieldRule[]> = {
  perk: [f("text", "string", "Text")],
  link: [f("text", "string", "Text"), f("url", "string", "URL")],
  navbar: [LEFT],
  seo: [f("meta_title", "string", "Meta title", { required: true, max_length: 60 }), f("meta_description", "string", "Meta description", { min_length: 50, required: true })],
  button: [f("text", "string", "Text"), f("variant", "enum", "Variant", { default: "primary", values: ["primary", "muted"], max_length: null })],
};
const draft = () => new ComponentDraft((t) => RULES[t]);
const perk = (id: string, position: number, text: string): RowModel => ({ id, position, text });

/** A stand-in API that records each write; `refuse` refuses writes whose values match. */
function recorder(refuse: (v: Record<string, unknown>) => string | null = () => null, children: Record<string, RowModel[]> = {}) {
  const log: string[] = [];
  let n = 0;
  const w: Writer = {
    create: async (entity, values) => {
      const why = refuse(values);
      log.push(`create ${entity} ${JSON.stringify(values)}${why ? " REFUSED" : ""}`);
      return why ? { ok: false, error: { message: why } } : { ok: true, value: { id: `${entity}:${++n}` } };
    },
    patch: async (m, fields) => {
      const why = refuse(fields);
      log.push(`patch ${m.id} ${JSON.stringify(fields)}${why ? " REFUSED" : ""}`);
      return why ? { ok: false, error: { message: why } } : { ok: true };
    },
    remove: async (m) => { log.push(`delete ${m.id}`); return { ok: true }; },
    children: async (_e, column, id) => children[`${column}=${id}`] ?? [],
  };
  return { w, log };
}

describe("component draft", () => {
  it("adds a perk at the end, with its position, naming its parent", async () => {
    const d = draft();
    const lk = listKey(ROOT, "perks");
    d.setLive(lk, "perk", "perks", [perk("p1", 1, "Basic"), perk("p2", 2, "Standard")]);
    expect(d.isDirty).toBe(false);
    const k = d.add(ROOT, PERKS);
    d.set(k, "text", "24/7 support");
    expect(d.keys(lk)).toEqual(["p1", "p2", k]);
    expect(d.isDirty).toBe(true);
    const { w, log } = recorder();
    const out = await d.save("7", w);
    expect(out.ok).toBe(true);
    expect(log).toEqual([`create perks {"text":"24/7 support","plan_perks_id":7,"position":3}`]);
  });

  it("a reorder patches only the moved rows' positions", async () => {
    const d = draft();
    const lk = listKey(ROOT, "perks");
    d.setLive(lk, "perk", "perks", [perk("p1", 1, "A"), perk("p2", 2, "B"), perk("p3", 3, "C")]);
    d.move(lk, 2, 0);
    expect(d.keys(lk)).toEqual(["p3", "p1", "p2"]);
    const { w, log } = recorder();
    await d.save("1", w);
    expect(log.sort()).toEqual([`patch p1 {"position":2}`, `patch p2 {"position":3}`, `patch p3 {"position":1}`]);
  });

  it("an edit sends only the changed field; writing the stored value back is no change", async () => {
    const d = draft();
    const lk = listKey(ROOT, "perks");
    d.setLive(lk, "perk", "perks", [perk("p1", 1, "A"), perk("p2", 2, "B")]);
    d.set("p1", "text", "A2");
    d.set("p2", "text", "B");
    const { w, log } = recorder();
    await d.save("1", w);
    expect(log).toEqual([`patch p1 {"text":"A2"}`]);
  });

  it("existing rows with gaps in their numbers aren't renumbered by an unrelated save", async () => {
    const d = draft();
    const lk = listKey(ROOT, "perks");
    d.setLive(lk, "perk", "perks", [perk("p1", 1, "A"), perk("p3", 3, "C")]);
    expect(d.isDirty).toBe(false);
    d.set("p1", "text", "A!");
    const { w, log } = recorder();
    await d.save("1", w);
    expect(log).toEqual([`patch p1 {"text":"A!"}`]);
  });

  it("a new navbar with links: the navbar first, then its links with its new id", async () => {
    const d = draft();
    d.setLive(listKey(ROOT, "navbar"), "navbar", "navbars", []);
    const nav = d.add(ROOT, NAVBAR);
    const a = d.add(nav, LEFT);
    d.set(a, "text", "Pricing");
    const b = d.add(nav, LEFT);
    d.set(b, "text", "Blog");
    const { w, log } = recorder();
    const out = await d.save("1", w);
    expect(out).toMatchObject({ ok: true, wrote: 3 });
    expect(log).toEqual([
      `create navbars {"global_id":1,"position":1}`,
      `create links {"text":"Pricing","navbar_left_navbar_items_id":"navbars:1","position":1}`,
      `create links {"text":"Blog","navbar_left_navbar_items_id":"navbars:1","position":2}`,
    ]);
  });

  it("removing a navbar deletes its links first, then the navbar", async () => {
    const d = draft();
    d.setLive(listKey(ROOT, "navbar"), "navbar", "navbars", [{ id: "nav1", position: 1 }]);
    d.remove("nav1");
    expect(d.keys(listKey(ROOT, "navbar"))).toEqual([]);
    const { w, log } = recorder(() => null, { "navbar_left_navbar_items_id=nav1": [perk("l1", 1, "Pricing"), perk("l2", 2, "Blog")] });
    await d.save("1", w);
    expect(log).toEqual(["delete l1", "delete l2", "delete nav1"]);
    expect(d.isDirty).toBe(false);
  });

  it("a refused write keeps that row dirty with its message under the field; the rest are saved", async () => {
    const d = draft();
    const lk = listKey(ROOT, "perks");
    d.setLive(lk, "perk", "perks", [perk("p1", 1, "A")]);
    const ok = d.add(ROOT, PERKS);
    d.set(ok, "text", "fine");
    const bad = d.add(ROOT, PERKS);
    d.set(bad, "text", "bad");
    const { w } = recorder((v) => (v.text === "bad" ? "Text isn't allowed (hook_refused: perk, hook: validate)" : null));
    const out = await d.save("1", w);
    expect(out).toMatchObject({ ok: false, wrote: 1, failed: 1, fieldErrors: true });
    expect(d.errorsOf(bad)).toEqual({ text: "Text isn't allowed" });
    expect(d.open(lk)).toBe(bad);
    expect(d.isDirty).toBe(true);
  });

  it("a refusal that names no field goes on the component", async () => {
    const d = draft();
    d.setLive(listKey(ROOT, "perks"), "perk", "perks", [perk("p1", 1, "A")]);
    d.set("p1", "text", "B");
    const { w } = recorder(() => "You may only change your own entries");
    await d.save("1", w);
    expect(d.errorsOf("p1")).toEqual({ "": "You may only change your own entries" });
  });

  it("checks before writing: required and min length wait for a draft, max length doesn't", () => {
    const d = draft();
    d.setLive(listKey(ROOT, "seo"), "seo", "seos", [{ id: "s1", position: 1, meta_title: null, meta_description: "short" }]);
    expect(d.check(true)).toBe(0);
    expect(d.check(false)).toBe(1);
    expect(d.errorsOf("s1")).toEqual({
      meta_title: "Meta title is required",
      meta_description: "Meta description needs at least 50 characters (this has 5)",
    });
    d.set("s1", "meta_title", "x".repeat(61));
    expect(d.check(true)).toBe(1);
    expect(d.errorsOf("s1").meta_title).toBe("Meta title can have at most 60 characters (this has 61)");
  });

  it("a new single component gets its defaults; Revert drops everything", () => {
    const d = draft();
    d.setLive(listKey(ROOT, "cta"), "button", "buttons", []);
    const k = d.add(ROOT, comp("cta", "button", true, "buttons", "plan_id"));
    expect(d.value(k, "variant")).toBe("primary");
    d.revert();
    expect(d.keys(listKey(ROOT, "cta"))).toEqual([]);
    expect(d.isDirty).toBe(false);
  });

  it("a saved row is adopted when the server sends it back", async () => {
    const d = draft();
    const lk = listKey(ROOT, "perks");
    d.setLive(lk, "perk", "perks", []);
    const k = d.add(ROOT, PERKS);
    d.set(k, "text", "new");
    const { w } = recorder();
    await d.save("1", w);
    expect(d.isDirty).toBe(false);
    expect(d.keys(lk)).toEqual([k]);
    d.setLive(lk, "perk", "perks", [perk("perks:1", 1, "new")]);
    expect(d.keys(lk)).toEqual(["perks:1"]);
  });
});

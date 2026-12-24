import { describe, expect, it } from "vitest";
import {
  LinkListSource, RelationDraft, entryErrors, isInverseLinkRule, isInverseListRule, isStoringListRule, isToOneRule, toOneColumns,
  writtenColumn, type LinkItem, type RelationRule,
} from "../src/components/edit/relations/relationDraft";
import type { FieldRule } from "../src/components/edit/fields";
import { ComponentDraft, ROOT, listKey, type RowModel, type Writer } from "../src/components/edit/componentDraft";

/* The relation field's staging and Save (agents/chunks/03-relations/notes/relation-field.md). */

const base = { required: false, max_length: null, min_length: null, default: null, hint: null };
const PRODUCT: RelationRule = {
  ...base, name: "product", kind: "relation", label: "Product", target: "product", target_entity: "products",
  target_title: "name", target_dp: true, to_many: false, single: true, inverse: false, entity: "plans",
  column: "product_document_id", target_column: "product_document_id", position_column: null,
};
const PLANS = {
  ...base, name: "plans", kind: "relation", label: "Plans", target: "plan", target_entity: "plans",
  target_title: "name", target_dp: true, to_many: true, single: false, inverse: true, entity: "plans",
  column: null, target_column: "product_document_id", position_column: "product_position",
} as RelationRule & { position_column: string };
const NAME: FieldRule = { ...base, name: "name", kind: "string", label: "Name", target: null, max_length: 255 };

const plan = (id: string, position: number | null): LinkItem => ({
  key: id, documentId: `doc-${id}`, title: `Plan ${id}`, status: "draft", position, model: { id } as RowModel,
});

/** A stand-in API recording each patch; `refuse` names the row ids it refuses. */
function recorder(refuse: string[] = []) {
  const log: string[] = [];
  const w: Pick<Writer, "patch" | "create" | "remove"> = {
    patch: async (m, fields) => {
      const no = refuse.includes(m.id);
      log.push(`patch ${m.id} ${JSON.stringify(fields)}${no ? " REFUSED" : ""}`);
      return no ? { ok: false, error: { message: "write failed: You may only change your own entries (hook_refused)" } } : { ok: true };
    },
    create: async (entity, values) => { log.push(`create ${entity} ${JSON.stringify(values)}`); return { ok: true }; },
    remove: async (m) => { log.push(`remove ${m.id}`); return { ok: true }; },
  };
  return { w, log };
}

describe("relation rules", () => {
  it("tells the kinds apart and writes a to-one's column", () => {
    expect(isToOneRule(PRODUCT)).toBe(true);
    expect(isInverseListRule(PRODUCT)).toBe(false);
    expect(isInverseListRule(PLANS)).toBe(true);
    expect(writtenColumn(PRODUCT)).toBe("product_document_id");
    expect(writtenColumn(NAME)).toBe("name");
    expect(toOneColumns([NAME, PRODUCT, PLANS])).toEqual(["product_document_id"]);
  });

  it("puts a relation refusal under the to-one field", () => {
    expect(entryErrors({ message: "write failed: The chosen product has no French (fr) version (hook_refused)" }, [NAME, PRODUCT]))
      .toEqual({ product: "The chosen product has no French (fr) version" });
    expect(entryErrors({ message: "x", fieldErrors: { product_document_id: "Pick a product" } }, [NAME, PRODUCT]))
      .toEqual({ product: "Pick a product" });
  });
});

describe("inverse relation draft", () => {
  it("adds an entry at the end: one write, the hook places it last", async () => {
    const d = new RelationDraft();
    d.setLive("plans", [plan("1", 1), plan("2", 2)]);
    expect(d.isDirty).toBe(false);
    d.add("plans", plan("9", 4));
    expect(d.keys("plans")).toEqual(["1", "2", "9"]);
    expect(d.documentIds("plans")).toEqual(["doc-1", "doc-2", "doc-9"]);
    expect(d.isUnsaved("plans", "9")).toBe(true);
    expect(d.isDirty).toBe(true);
    const { w, log } = recorder();
    const out = await d.save("plans", PLANS, "prod", w);
    expect(out.ok).toBe(true);
    expect(log).toEqual([`patch 9 {"product_document_id":"prod"}`]);
    expect(d.isDirty).toBe(false);
    // The row arrives from the server: nothing staged any more.
    d.setLive("plans", [plan("1", 1), plan("2", 2), plan("9", 3)]);
    expect(d.keys("plans")).toEqual(["1", "2", "9"]);
    expect(d.isDirty).toBe(false);
  });

  it("numbers the list again after a move, writing only the rows whose place changed", async () => {
    const d = new RelationDraft();
    d.setLive("plans", [plan("1", 1), plan("2", 2), plan("3", 3)]);
    d.move("plans", 2, 0);
    expect(d.keys("plans")).toEqual(["3", "1", "2"]);
    expect(d.isDirty).toBe(true);
    d.move("plans", 0, 2);
    expect(d.isDirty).toBe(false);
    d.move("plans", 0, 1);
    const { w, log } = recorder();
    await d.save("plans", PLANS, "prod", w);
    expect(log.sort()).toEqual([`patch 1 {"product_position":2}`, `patch 2 {"product_position":1}`]);
  });

  it("numbers an added entry dragged above the others with the rest", async () => {
    const d = new RelationDraft();
    d.setLive("plans", [plan("1", 1), plan("2", 2)]);
    d.add("plans", plan("9", null));
    d.move("plans", 2, 0);
    const { w, log } = recorder();
    await d.save("plans", PLANS, "prod", w);
    expect(log.sort()).toEqual([
      `patch 1 {"product_position":2}`, `patch 2 {"product_position":3}`, `patch 9 {"product_document_id":"prod","product_position":1}`,
    ]);
  });

  it("removes an entry by emptying its link and place", async () => {
    const d = new RelationDraft();
    d.setLive("plans", [plan("1", 1), plan("2", 2)]);
    d.remove("plans", "1");
    expect(d.keys("plans")).toEqual(["2"]);
    const { w, log } = recorder();
    await d.save("plans", PLANS, "prod", w);
    expect(log).toEqual([`patch 1 {"product_document_id":null,"product_position":null}`]);
    expect(d.keys("plans")).toEqual(["2"]);
    d.setLive("plans", [plan("2", 2)]);
    expect(d.isDirty).toBe(false);
  });

  it("keeps a refused write staged with its message; the rest stay saved", async () => {
    const d = new RelationDraft();
    d.setLive("plans", [plan("1", 1), plan("2", 2)]);
    d.add("plans", plan("9", null));
    d.remove("plans", "2");
    const { w } = recorder(["2"]);
    const out = await d.save("plans", PLANS, "prod", w);
    expect(out.ok).toBe(false);
    expect(out.failed).toBe(1);
    expect(d.error("plans")).toBe("You may only change your own entries");
    expect(d.rowError("plans", "2")).toBe("You may only change your own entries");
    expect(d.isUnsaved("plans", "9")).toBe(false);
    expect(d.isDirty).toBe(true);
    d.revert();
    expect(d.keys("plans")).toEqual(["1", "2", "9"]);
    expect(d.error("plans")).toBe(null);
  });

  it("Revert drops what was staged", () => {
    const d = new RelationDraft();
    d.setLive("plans", [plan("1", 1), plan("2", 2)]);
    d.add("plans", plan("9", null));
    d.move("plans", 0, 1);
    d.remove("plans", "1");
    d.revert();
    expect(d.keys("plans")).toEqual(["1", "2"]);
    expect(d.isDirty).toBe(false);
  });
});

/* Chunk 03: article.categories (link rows of the form's ComponentDraft) and category.articles
 * (an inverse list whose Save creates and deletes link rows under the article drafts). */
const CATEGORIES = {
  ...base, name: "categories", kind: "relation", label: "Categories", target: "category", target_entity: "categories",
  target_title: "name", target_dp: false, to_many: true, single: false, inverse: false, entity: "article_categories",
  column: "article_id", target_column: "category_document_id", position_column: "position", link: true,
  component: "article_category", title_column: "category.name", document_column: "category_document_id",
} as RelationRule & { component: string; column: string; position_column: string };
const ARTICLES = {
  ...base, name: "articles", kind: "relation", label: "Articles", target: "article", target_entity: "articles",
  target_title: "title", target_dp: true, to_many: true, single: false, inverse: true, entity: "article_categories",
  column: null, target_column: "category_document_id", position_column: "article_position", link: true,
  component: "article_category", link_column: "article_id", title_column: "article.title", document_column: "article.document_id",
} as RelationRule & { position_column: string; link_column: string };

const link = (id: string, cat: string, position: number): RowModel => ({ id, category_document_id: cat, "category.name": `Cat ${cat}`, position });

/** A stand-in API for the component draft's Save, recording every write. */
function api(refuse: (op: string, values: Record<string, unknown>) => string | null = () => null) {
  const log: string[] = [];
  let n = 0;
  const w: Writer = {
    create: async (entity, values) => {
      const no = refuse("create", values);
      log.push(`create ${entity} ${JSON.stringify(values)}${no ? " REFUSED" : ""}`);
      return no ? { ok: false, error: { message: `write failed: ${no} (hook_refused)` } } : { ok: true, value: { id: `new-${++n}` } };
    },
    patch: async (m, fields) => { log.push(`patch ${m.id} ${JSON.stringify(fields)}`); return { ok: true }; },
    remove: async (m) => {
      const no = refuse("remove", { id: m.id });
      log.push(`remove ${m.id}${no ? " REFUSED" : ""}`);
      return no ? { ok: false, error: { message: `write failed: ${no} (hook_refused)` } } : { ok: true };
    },
    children: async () => [],
  };
  return { w, log };
}

describe("link relation rules", () => {
  it("tells a stored list from an inverse link list", () => {
    expect(isStoringListRule(CATEGORIES)).toBe(true);
    expect(isInverseListRule(CATEGORIES)).toBe(false);
    expect(isInverseLinkRule(ARTICLES)).toBe(true);
    expect(isStoringListRule(ARTICLES)).toBe(false);
    expect(isStoringListRule(PLANS)).toBe(false);
  });
});

describe("a stored link list (article.categories)", () => {
  const lk = listKey(ROOT, "categories");
  const setup = () => {
    const d = new ComponentDraft(() => []);
    d.setLive(lk, "article_category", "article_categories", [link("l1", "c1", 1), link("l2", "c2", 2)]);
    return { d, src: new LinkListSource(d, CATEGORIES) };
  };

  it("shows the links in order with their category names, and leaves them out of the picker", () => {
    const { src } = setup();
    expect(src.keys(lk)).toEqual(["l1", "l2"]);
    expect(src.item(lk, "l2")?.title).toBe("Cat c2");
    expect(src.documentIds(lk)).toEqual(["c1", "c2"]);
  });

  it("adds, reorders and removes as rows of the form, saved with the entry", async () => {
    const { d, src } = setup();
    const k = src.add({ documentId: "c3", title: "Moon" });
    expect(src.item(lk, k)?.title).toBe("Moon");
    expect(src.isUnsaved(lk, k)).toBe(true);
    src.move(lk, 2, 0);
    src.remove(lk, "l1");
    expect(src.keys(lk)).toEqual([k, "l2"]);
    expect(d.isDirty).toBe(true);
    const { w, log } = api();
    const out = await d.save("5", w);
    expect(out.ok).toBe(true);
    expect(log).toEqual([
      // l2 stays second: only the new row and the removed one are written
      `create article_categories {"category_document_id":"c3","article_id":5,"position":1}`,
      "remove l1",
    ]);
  });

  it("brings back a link removed and picked again, instead of a second one", async () => {
    const { d, src } = setup();
    src.remove(lk, "l1");
    src.add({ documentId: "c1", title: "Cat c1" });
    expect(src.keys(lk)).toEqual(["l2", "l1"]);
    const { w, log } = api();
    await d.save("5", w);
    expect(log.sort()).toEqual([`patch l1 {"position":2}`, `patch l2 {"position":1}`]);
  });

  it("shows a refused removal under the field and keeps it staged", async () => {
    const { d, src } = setup();
    src.remove(lk, "l2");
    const { w } = api((op) => (op === "remove" ? "Translators don't delete entries" : null));
    const out = await d.save("5", w);
    expect(out.ok).toBe(false);
    expect(src.error(lk)).toBe("Translators don't delete entries");
    expect(d.isDirty).toBe(true);
  });
});

/* Chunk 03: links inside components (a pricing block's plans) hang from the component row's key. */
const PRICING_PLANS = {
  ...base, name: "plans", kind: "relation", label: "Plans", target: "plan", target_entity: "plans",
  target_title: "name", target_dp: true, target_localized: true, to_many: true, single: false, inverse: false,
  entity: "pricing_plans", column: "pricing_block_id", target_column: "plan_document_id", position_column: "position",
  link: true, component: "pricing_plan", title_column: "plan.name", document_column: "plan_document_id",
} as RelationRule & { component: string; column: string; position_column: string };

describe("a link list inside a component (pricing_block.plans)", () => {
  const block = "pricing_block:01";
  const lk = listKey(block, "plans");
  const plan = (id: string, doc: string, position: number): RowModel => ({ id, plan_document_id: doc, "plan.name": `Plan ${doc}`, position });
  const setup = () => {
    const d = new ComponentDraft((t) => (t === "pricing_block" ? [PRICING_PLANS] : []));
    d.setLive(lk, "pricing_plan", "pricing_plans", [plan("p1", "starter", 1), plan("p2", "pro", 2)]);
    return { d, src: new LinkListSource(d, PRICING_PLANS, block) };
  };

  it("adds under the block (its text id), reorders and shows the target's status", async () => {
    const { d, src } = setup();
    src.setStatuses({ pro: "draft" });
    expect(src.item(lk, "p2")?.status).toBe("draft");
    const k = src.add({ documentId: "team", title: "Team" });
    expect(src.keys(lk)).toEqual(["p1", "p2", k]);
    src.move(lk, 1, 0);
    const { w, log } = api();
    expect((await d.save("1", w)).ok).toBe(true);
    expect(log.sort()).toEqual([
      `create pricing_plans {"plan_document_id":"team","pricing_block_id":"pricing_block:01","position":3}`,
      `patch p1 {"position":2}`,
      `patch p2 {"position":1}`,
    ]);
  });

  it("removing the block deletes its links first", async () => {
    const d = new ComponentDraft((t) => (t === "pricing_block" ? [PRICING_PLANS] : []));
    const zone = listKey(ROOT, "pricing");
    d.setLive(zone, "pricing_block", "pricing_blocks", [{ id: block, heading: "Pricing", position: 1 }]);
    d.remove(block);
    const log: string[] = [];
    const w: Writer = {
      create: async () => ({ ok: true }),
      patch: async () => ({ ok: true }),
      remove: async (m) => { log.push(`remove ${m.id}`); return { ok: true }; },
      children: async (entity, column, parentId) => (entity === "pricing_plans" && column === "pricing_block_id" && parentId === block ? [plan("p1", "starter", 1)] : []),
    };
    expect((await d.save("1", w)).ok).toBe(true);
    expect(log).toEqual(["remove p1", `remove ${block}`]);
  });
});

describe("an inverse link list (category.articles)", () => {
  const art = (linkId: string, doc: string, pos: number): LinkItem => ({
    key: linkId, documentId: doc, title: `Article ${doc}`, status: "draft", position: pos, model: { id: linkId } as RowModel,
  });

  it("adds an article as a link under its draft, removes by deleting the link, reorders article_position", async () => {
    const d = new RelationDraft();
    d.setLive("articles", [art("l1", "a1", 1), art("l2", "a2", 2)]);
    d.add("articles", { key: "7", documentId: "a7", title: "Article a7", status: "draft", position: null, model: { id: "7" } as RowModel });
    const { w, log } = api();
    await d.save("articles", ARTICLES, "cat-doc", w);
    expect(log).toEqual([`create article_categories {"article_id":7,"category_document_id":"cat-doc"}`]);

    const d2 = new RelationDraft();
    d2.setLive("articles", [art("l1", "a1", 1), art("l2", "a2", 2), art("l3", "a3", 3)]);
    d2.remove("articles", "l3");
    d2.move("articles", 1, 0);
    const r2 = api();
    await d2.save("articles", ARTICLES, "cat-doc", r2.w);
    expect(r2.log[0]).toBe("remove l3");
    expect(r2.log.slice(1).sort()).toEqual([`patch l1 {"article_position":2}`, `patch l2 {"article_position":1}`]);
  });

  it("keeps a refused link staged with its message (judged on the article, Q1)", async () => {
    const d = new RelationDraft();
    d.setLive("articles", [art("l1", "a1", 1)]);
    d.add("articles", { key: "9", documentId: "a9", title: "Theirs", status: "draft", position: null, model: { id: "9" } as RowModel });
    const { w } = api((op) => (op === "create" ? "You may only change your own entries" : null));
    const out = await d.save("articles", ARTICLES, "cat-doc", w);
    expect(out.ok).toBe(false);
    expect(d.error("articles")).toBe("You may only change your own entries");
    expect(d.rowError("articles", "9")).toBe("You may only change your own entries");
    expect(d.isUnsaved("articles", "9")).toBe(true);
  });

  it("brings back a removed article picked again", () => {
    const d = new RelationDraft();
    d.setLive("articles", [art("l1", "a1", 1), art("l2", "a2", 2)]);
    d.remove("articles", "l1");
    d.add("articles", { key: "1", documentId: "a1", title: "Article a1", status: "draft", position: null, model: { id: "1" } as RowModel });
    expect(d.keys("articles")).toEqual(["l2", "l1"]);
    expect(d.isUnsaved("articles", "l1")).toBe(false);
  });
});

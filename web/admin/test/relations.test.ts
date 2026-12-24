import { describe, expect, it } from "vitest";
import {
  RelationDraft, entryErrors, isInverseListRule, isToOneRule, toOneColumns, writtenColumn, type LinkItem, type RelationRule,
} from "../src/components/edit/relations/relationDraft";
import type { FieldRule } from "../src/components/edit/fields";
import type { RowModel, Writer } from "../src/components/edit/componentDraft";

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
  const w: Pick<Writer, "patch"> = {
    patch: async (m, fields) => {
      const no = refuse.includes(m.id);
      log.push(`patch ${m.id} ${JSON.stringify(fields)}${no ? " REFUSED" : ""}`);
      return no ? { ok: false, error: { message: "write failed: You may only change your own entries (hook_refused)" } } : { ok: true };
    },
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

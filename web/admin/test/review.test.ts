import { describe, expect, it } from "vitest";
import { findType } from "../src/contentTypes";
import { chipText, filterFields, listQuery, personValue, serializeFilters } from "../src/filters";
import { joinLabels, sinceLine } from "../src/review";

// Chunk 12: the list's review filters, the "Assigned to me" chip and the panel's words.
const review = { stages: [
  { id: "1", name: "To do", color: "#4945FF" },
  { id: "3", name: "Ready to review", color: "#9736E8" },
] };
const article = findType("article")!;

describe("review filters", () => {
  it("offers Review stage and Assignee only with a workflow", () => {
    expect(filterFields(article).some((f) => f.name === "review_stage_id")).toBe(false);
    const names = filterFields(article, review).map((f) => f.name);
    expect(names).toContain("review_stage_id");
    expect(names).toContain("assignee_id");
  });

  it("builds the server's where from stage and assignee filters", () => {
    const filters = serializeFilters([
      { field: "review_stage_id", op: "ne", value: "3" },
      { field: "assignee_id", op: "eq", value: personValue("usr_reviewer", "Rita Reviewer") },
    ])!;
    const q = listQuery(article, new URLSearchParams({ locale: "en", filters }), "en", { review, me: "usr_editor" });
    expect(q.where.review_stage_id).toEqual({ ne: 3 });
    expect(q.where.assignee_id).toEqual({ eq: "usr_reviewer" });
    expect(chipText(q.filters[0]!, q.fields)).toBe("Review stage is not Ready to review");
    expect(chipText(q.filters[1]!, q.fields)).toBe("Assignee is Rita Reviewer");
  });

  it("is empty / is not empty need no value", () => {
    const filters = serializeFilters([{ field: "assignee_id", op: "empty", value: "" }])!;
    const q = listQuery(article, new URLSearchParams({ filters }), "en", { review });
    expect(q.where.assignee_id).toEqual({ eq: "" });
    expect(chipText(q.filters[0]!, q.fields)).toBe("Assignee is empty");
  });

  it("Assigned to me narrows to the signed-in person, only with a workflow", () => {
    const p = new URLSearchParams({ assigned: "me" });
    expect(listQuery(article, p, "en", { review, me: "usr_editor" }).where.assignee_id).toBe("usr_editor");
    expect(listQuery(article, p, "en", { review, me: "usr_editor" }).assignedToMe).toBe(true);
    expect(listQuery(article, p, "en", {}).where.assignee_id).toBeUndefined();
  });

  it("drops stage filters on a type without a workflow", () => {
    const filters = serializeFilters([{ field: "review_stage_id", op: "eq", value: "1" }])!;
    expect(listQuery(article, new URLSearchParams({ filters }), "en").filters).toEqual([]);
  });
});

describe("review words", () => {
  it("joins type names", () => {
    expect(joinLabels(["Articles"])).toBe("Articles");
    expect(joinLabels(["Articles", "Pages"])).toBe("Articles and Pages");
    expect(joinLabels(["A", "B", "C"])).toBe("A, B and C");
  });
  it("says how long an entry has been in its stage", () => {
    expect(sinceLine("Ready to review", null, "Arthur Author")).toBeNull();
    const two = new Date(Date.now() - 2 * 86400000).toISOString();
    expect(sinceLine("Ready to review", two, "Arthur Author")).toMatch(/^In Ready to review since .+ · moved by Arthur Author$/);
  });
});

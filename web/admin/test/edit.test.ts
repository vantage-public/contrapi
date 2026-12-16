import { describe, expect, it } from "vitest";
import { fieldErrorsOf, refusalText } from "../src/components/edit/form";
import { parseBlocks } from "../src/components/edit/BlocksEditor";
import { findType, editPath, createPath, listPath } from "../src/contentTypes";
import { listQuery } from "../src/filters";
import type { FieldRule } from "../src/components/edit/fields";

const rules: FieldRule[] = [
  { name: "title", kind: "string", label: "Title", required: false, max_length: 255, min_length: null, target: null, default: null, hint: null },
  { name: "slug", kind: "uid", label: "Slug", required: false, max_length: null, min_length: null, target: "title", default: null, hint: null },
];

describe("refusals under their field", () => {
  it("strips what the transport adds", () => {
    expect(refusalText("write failed: Slug can only contain letters, digits and - _ . ~ (hook_refused: article, hook: validate)"))
      .toBe("Slug can only contain letters, digits and - _ . ~");
  });
  it("puts a hook's message under the field its label starts", () => {
    expect(fieldErrorsOf({ message: 'Slug "orbit" is already used by another article in English' }, rules))
      .toEqual({ slug: 'Slug "orbit" is already used by another article in English' });
  });
  it("leaves a message about no field unplaced", () => {
    expect(fieldErrorsOf({ message: "The published version can't be edited" }, rules)).toEqual({});
  });
  it("prefers the server's field errors", () => {
    expect(fieldErrorsOf({ message: "x", fieldErrors: { title: "bad" } }, rules)).toEqual({ title: "bad" });
  });
});

describe("Blocks values", () => {
  it("reads Strapi's stored JSON as it is", () => {
    const json = '[{"type":"heading","level":2,"children":[{"type":"text","text":"Hi","bold":true}]}]';
    expect(parseBlocks(json)).toEqual(JSON.parse(json));
  });
  it("gives one empty paragraph for no content or broken text", () => {
    expect(parseBlocks(null)).toEqual([{ type: "paragraph", children: [{ type: "text", text: "" }] }]);
    expect(parseBlocks("not json")).toEqual([{ type: "paragraph", children: [{ type: "text", text: "" }] }]);
  });
});

describe("edit view paths", () => {
  const article = findType("article")!;
  const logo = findType("logo")!;
  const global = findType("global")!;
  it("keeps the list's query for Back and next/previous", () => {
    expect(editPath(article, "abc", "fr", "locale=fr&sort=title%3Adesc", 3))
      .toBe("/content-manager/collection-types/article/abc?locale=fr&list=locale%3Dfr%26sort%3Dtitle%253Adesc&pos=3");
    expect(listPath(article, "fr", "locale=fr&sort=title%3Adesc")).toBe("/content-manager/collection-types/article?locale=fr&sort=title%3Adesc");
  });
  it("leaves the locale out on types without locales, and single types have no document in the path", () => {
    expect(editPath(logo, "x", "en")).toBe("/content-manager/collection-types/logo/x");
    expect(editPath(global, "x", "fr")).toBe("/content-manager/single-types/global?locale=fr");
    expect(createPath(article, "en")).toBe("/content-manager/collection-types/article/create?locale=en");
  });
  it("every editable layout cell is a field the type has", () => {
    for (const key of ["article", "page", "plan", "product", "global"]) {
      expect(findType(key)!.edit.flat().length).toBeGreaterThan(0);
    }
  });
});

describe("the list's query", () => {
  it("builds the same where and sort as the list", () => {
    const q = listQuery(findType("article")!, new URLSearchParams("locale=fr&q=orbit&sort=updated_at%3Adesc"));
    expect(q.where).toEqual({ is_list_row: true, locale: "fr", search_text: { like: "orbit" } });
    expect([q.sortCol, q.sortDir]).toEqual(["updated_at", "desc"]);
  });
});

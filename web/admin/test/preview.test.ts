import { describe, expect, it } from "vitest";
import { findType } from "../src/contentTypes";
import { previewBlocked, previewPath, previewSrc } from "../src/preview";

const ready = { state: "ready", path: "/en/blog/orbit", url: "https://site.test/api/preview?secret=a%26b" } as const;

describe("the address the preview opens (chunk 11)", () => {
  it("keeps the site's secret and adds the path and the version", () => {
    const u = new URL(previewSrc(ready, "draft")!);
    expect(u.origin + u.pathname).toBe("https://site.test/api/preview");
    expect(Object.fromEntries(u.searchParams)).toEqual({ secret: "a&b", url: "/en/blog/orbit", status: "draft" });
    expect(new URL(previewSrc(ready, "published")!).searchParams.get("status")).toBe("published");
  });
  it("is nothing without a page, an address, or a web address", () => {
    expect(previewSrc(null, "draft")).toBeNull();
    expect(previewSrc({ state: "off" }, "draft")).toBeNull();
    expect(previewSrc({ state: "no_slug" }, "draft")).toBeNull();
    expect(previewSrc({ ...ready, url: "site.test" }, "draft")).toBeNull();
    expect(previewSrc({ ...ready, url: "javascript:alert(1)" }, "draft")).toBeNull();
  });
});

describe("opening the preview", () => {
  it("has a route per kind of type, with the locale and the published version in the query", () => {
    expect(previewPath(findType("article")!, "doc1", "fr")).toBe("/content-manager/collection-types/article/doc1/preview?locale=fr");
    expect(previewPath(findType("article")!, "doc1", "fr", "published")).toBe("/content-manager/collection-types/article/doc1/preview?locale=fr&status=published");
    expect(previewPath(findType("blog_page")!, "doc1", "en")).toBe("/content-manager/single-types/blog_page/preview?locale=en");
  });
  it("waits for a save and a slug", () => {
    expect(previewBlocked(ready, false)).toBeNull();
    expect(previewBlocked(ready, true)).toMatch(/save/);
    expect(previewBlocked({ state: "no_slug" }, false)).toMatch(/slug/);
  });
});

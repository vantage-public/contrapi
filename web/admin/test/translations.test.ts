import { describe, expect, it } from "vitest";
import { findType } from "../src/contentTypes";
import { localesFrom } from "../src/locales";
import { createLocalePath, plainText, translatePath, wordDiff } from "../src/translations";

describe("locales (chunk 07)", () => {
  const l = localesFrom([
    { code: "fr", name: "French (fr)", isDefault: false },
    { code: "en", name: "English (en)", isDefault: true },
    { code: "de", name: "German (de)", isDefault: false },
  ]);
  it("puts the default first and keeps the rest in order", () => {
    expect(l.locales.map((x) => x.code)).toEqual(["en", "fr", "de"]);
    expect(l.defaultCode).toBe("en");
  });
  it("names a locale by its display name, or its code when it isn't configured", () => {
    expect(l.name("fr")).toBe("French (fr)");
    expect(l.name("pt-BR")).toBe("pt-BR");
    expect(l.has("de")).toBe(true);
    expect(l.has("es")).toBe(false);
  });
});

describe("translation routes", () => {
  it("opens the side-by-side screen, with the source when it isn't the default", () => {
    expect(translatePath(findType("article")!, "doc1", "fr")).toBe("/content-manager/collection-types/article/doc1/translate?locale=fr");
    expect(translatePath(findType("global")!, "doc1", "fr", "de")).toBe("/content-manager/single-types/global/translate?locale=fr&from=de");
  });
  it("opens a missing locale's create screen, filled in from another", () => {
    expect(createLocalePath(findType("testimonial")!, "doc1", "fr", "en")).toBe("/content-manager/collection-types/testimonial/doc1?locale=fr&fill=en");
  });
});

describe("what changed in the source", () => {
  it("marks the words that are new", () => {
    expect(wordDiff("Looking to streamline", "Looking to really streamline")).toEqual([
      { text: "Looking to ", added: false }, { text: "really", added: true }, { text: " streamline", added: false },
    ]);
  });
  it("reads rich text as its words", () => {
    const blocks = JSON.stringify([{ type: "paragraph", children: [{ type: "text", text: "Hello" }, { type: "text", text: "world" }] }]);
    expect(plainText(blocks, "blocks")).toBe("Hello world");
    expect(plainText(null, "string")).toBe("");
  });
});

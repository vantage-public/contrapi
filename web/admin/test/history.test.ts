import { describe, expect, it } from "vitest";
import { findType } from "../src/contentTypes";
import {
  blocksText, displayValue, eventText, groupPreview, historyPath, historySubtitle, missingRelationsText, versionDate, type PreviewField,
} from "../src/history";
import { deletedText } from "../src/components/DeleteDialog";

describe("relations in history and delete (chunk 03)", () => {
  it("shows a relation's target title, not its document id", () => {
    expect(displayValue("relation", "doc0planpro0000000000000", "Pro")).toBe("Pro");
    expect(displayValue("relation", "doc0planpro0000000000000", "(deleted)")).toBe("(deleted)");
    expect(displayValue("relation", null, null)).toBe("");
  });
  it("counts relations that can't come back and relations a delete removed", () => {
    expect(missingRelationsText(1)).toBe("1 related entry no longer exists");
    expect(missingRelationsText(3)).toBe("3 related entries no longer exist");
    expect(deletedText("Deleted document", 0)).toBe("Deleted document");
    expect(deletedText("2 entries deleted", 3)).toBe("2 entries deleted. 3 relations from other entries removed");
  });
});

const f = (path: string, label: string, value: unknown = "x", extra: Partial<PreviewField> = {}): PreviewField => ({
  path, label, kind: "string", value, changed: false, added: false, ...extra,
});

describe("historyPath", () => {
  it("builds the collection-type route with locale and version", () => {
    expect(historyPath(findType("plan")!, "doc1", "en", "v9")).toBe("/content-manager/collection-types/plan/doc1/history?locale=en&version=v9");
  });
  it("builds the single-type route", () => {
    expect(historyPath(findType("global")!, "ignored", "fr")).toBe("/content-manager/single-types/global/history?locale=fr");
  });
  it("leaves the locale out on types without locales", () => {
    expect(historyPath(findType("logo")!, "doc2", "en")).toBe("/content-manager/collection-types/logo/doc2/history");
  });
});

describe("eventText", () => {
  it("says what happened", () => {
    expect(eventText("saved")).toBe("Saved");
    expect(eventText("discarded")).toBe("Discarded changes");
    expect(eventText("restored", "2026-12-17T09:10:00Z")).toMatch(/^Restored from 17 Dec, \d\d:10$/);
    expect(eventText("restored", null)).toBe("Restored an earlier version");
  });
});

describe("versionDate and historySubtitle", () => {
  it("formats a version's date as in the wireframe", () => {
    expect(versionDate("2026-12-17T14:05:00")).toBe("17 Dec 2026, 14:05");
  });
  it("names the entry, its type and locale", () => {
    expect(historySubtitle(findType("plan")!, "Starter", "English (en)")).toBe("Starter (Plan), in English (en)");
    expect(historySubtitle(findType("logo")!, "Acme", null)).toBe("Acme (Logo)");
  });
});

describe("groupPreview", () => {
  it("keeps plain fields alone and groups component rows by field and row", () => {
    const s = groupPreview([
      f("name", "Name"),
      f("cta.text", "CTA › Text"),
      f("cta.url", "CTA › URL"),
      f("perks[0].text", "Perks 1 › Text"),
      f("perks[1].text", "Perks 2 › Text"),
      f("dynamic_zone[0]:hero_block.heading", "Dynamic zone 1 (Hero) › Heading"),
      f("dynamic_zone[0]:hero_block.ctas[0].text", "Dynamic zone 1 (Hero) › CTAs 1 › Text"),
    ]);
    expect(s.map((x) => (x.kind === "field" ? x.field.path : `${x.label}:${x.items.length}`))).toEqual([
      "name", "CTA:1", "Perks:2", "Dynamic zone:1",
    ]);
    const zone = s[3]!;
    if (zone.kind !== "group") throw new Error("zone");
    expect(zone.items[0]!.label).toBe("1 (Hero)");
    expect(zone.items[0]!.fields.map((x) => x.short)).toEqual(["Heading", "CTAs 1 › Text"]);
    const cta = s[1]!;
    if (cta.kind !== "group") throw new Error("cta");
    expect(cta.items[0]!.label).toBe("");
  });
});

describe("displayValue", () => {
  it("shows values as the read-only form does", () => {
    expect(displayValue("bool", false)).toBe("false");
    expect(displayValue("int", 9)).toBe("9");
    expect(displayValue("string", null)).toBe("");
    expect(displayValue("blocks", JSON.stringify([{ type: "paragraph", children: [{ type: "text", text: "Hi" }] }]))).toBe("Hi");
  });
  it("leaves text that isn't Blocks JSON as it is", () => {
    expect(blocksText("not json")).toBe("not json");
  });
});

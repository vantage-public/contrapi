import { describe, expect, it } from "vitest";
import { hasKnownRole, mayCreate, mayPublish, mayPublishIn, publishLocales, readsAll, roleLine, type Person } from "../src/person";

// Chunk 09: what the web derives from a person's roles and languages (navigation only).
const p = (roles: string[], locales: string[] = []): Person => ({ id: "u1", name: "Theo Writer", roles, locales });

describe("roleLine", () => {
  it("lists the roles, languages after the roles they limit", () => {
    expect(roleLine(p(["author", "translator"], ["fr"]))).toBe("Author, Translator (fr)");
    expect(roleLine(p(["translator"]))).toBe("Translator (no languages)");
    expect(roleLine(p(["editor"], ["en"]))).toBe("Editor (en)");
    expect(roleLine(p(["author"], ["fr"]))).toBe("Author");
    expect(roleLine(p(["super_admin"]))).toBe("Super Admin");
    expect(roleLine(p([]))).toBe("No role yet");
  });
});

describe("publishing languages", () => {
  it("is every language for editors, reviewers and super admins without languages", () => {
    expect(publishLocales(p(["reviewer"]))).toBeNull();
    expect(publishLocales(p(["editor"]))).toBeNull();
    expect(publishLocales(p(["super_admin"], ["fr"]))).toBeNull();
  });
  it("is the person's languages when limited, and a translator's own", () => {
    expect(publishLocales(p(["editor"], ["en"]))).toEqual(["en"]);
    expect(publishLocales(p(["author", "translator"], ["fr"]))).toEqual(["fr"]);
    expect(mayPublishIn(p(["translator"], ["fr"]), "en")).toBe(false);
    expect(mayPublishIn(p(["translator"], ["fr"]), null)).toBe(false);
    expect(mayPublishIn(p(["reviewer"]), null)).toBe(true);
  });
  it("is none for authors and translators without languages", () => {
    expect(mayPublish(p(["author"]))).toBe(false);
    expect(mayPublish(p(["translator"]))).toBe(false);
  });
});

describe("roles the rules know", () => {
  it("reads all unless the only reading role is author; unknown roles count as none", () => {
    expect(readsAll(p(["author"]))).toBe(false);
    expect(readsAll(p(["author", "translator"], ["fr"]))).toBe(true);
    expect(hasKnownRole(p(["intern"]))).toBe(false);
    expect(mayCreate(p(["reviewer"]))).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { blockedReason, entriesText, isSkipped, ranText } from "../src/releases";

// Chunk 14: the words the Releases list and the release page build from a release's numbers.
describe("entriesText", () => {
  it("counts ready entries while planned", () => {
    expect(entriesText({ state: "planned", entry_count: 2 }, { ready: 1, total: 2 })).toBe("1 of 2 ready");
    expect(entriesText({ state: "planned", entry_count: 0 }, { ready: 0, total: 0 })).toBe("0 entries");
    expect(entriesText({ state: "planned", entry_count: 3 }, null)).toBe("3 entries");
  });
  it("says what a release that ran did", () => {
    expect(entriesText({ state: "done", published_count: 1, unpublished_count: 0, skipped_count: 0 })).toBe("1 released");
    expect(entriesText({ state: "partial", published_count: 3, unpublished_count: 0, skipped_count: 1 })).toBe("3 released, 1 skipped");
    expect(entriesText({ state: "failed", published_count: 0, unpublished_count: 0, skipped_count: 2 })).toBe("Nothing released, 2 skipped");
  });
});

describe("ranText", () => {
  it("names the totals of a run", () => {
    expect(ranText({ published_count: 2, unpublished_count: 1, skipped_count: 1 })).toBe("Released 3 of 4 entries");
    expect(ranText({ published_count: 0, unpublished_count: 0, skipped_count: 2 })).toBe("Nothing was released");
  });
});

describe("blockedReason", () => {
  it("gives Strapi's reason per state and mode", () => {
    expect(blockedReason("empty", "all_or_nothing")).toBe("This release is empty.");
    expect(blockedReason("blocked", "all_or_nothing")).toBe("Some entries aren't ready. This release only publishes when every entry is ready.");
    expect(blockedReason("blocked", "allow_partial")).toBe("Nothing in this release is ready to publish.");
    expect(blockedReason("ready", "all_or_nothing")).toBeNull();
  });
});

describe("isSkipped", () => {
  it("tells the skipped outcomes apart", () => {
    expect(isSkipped("skipped_held")).toBe(true);
    expect(isSkipped("published")).toBe(false);
    expect(isSkipped(null)).toBe(false);
  });
});

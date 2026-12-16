import { describe, expect, it } from "vitest";
import { formatValue, relativeDate } from "../src/format";

describe("formatValue", () => {
  it("shows whole-dollar prices as dollars", () => {
    expect(formatValue(1300, "money")).toBe("$1,300");
  });
  it("shows a dash for empty values", () => {
    expect(formatValue(null)).toBe("-");
    expect(formatValue("", "money")).toBe("-");
  });
  it("shows booleans as Yes / No", () => {
    expect(formatValue(true, "bool")).toBe("Yes");
    expect(formatValue(false, "bool")).toBe("No");
  });
});

describe("relativeDate", () => {
  it("says how long ago", () => {
    const twoDays = new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString();
    expect(relativeDate(twoDays)).toBe("2 days ago");
  });
});

import { describe, expect, it } from "vitest";
import { acceptsText, filesWhere, formatBytes, middleTruncate, readQuery, strapiFile, thumbOf, type FileRow } from "../src/media";

// Chunk 08: the Media Library's helpers (the server filters and pages; these only build the query
// and the words).
describe("media helpers", () => {
  it("shortens long names in the middle and keeps the extension", () => {
    const n = middleTruncate("A futuristic scene showing digital content being launched into space.webp", 22);
    expect(n.endsWith(".webp")).toBe(true);
    expect(n.length).toBeLessThanOrEqual(22);
    expect(middleTruncate("logo.png", 22)).toBe("logo.png");
  });

  it("says what a field accepts", () => {
    expect(acceptsText(["image"])).toBe("images only");
    expect(acceptsText(["image", "video", "file"])).toBe("images, videos and files");
  });

  it("formats sizes", () => {
    expect(formatBytes("371")).toBe("371 B");
    expect(formatBytes(123400)).toBe("123 KB");
    expect(formatBytes(4_200_000)).toBe("4.2 MB");
  });

  it("asks the server for this folder (0 = Home), or everywhere while searching", () => {
    const base = readQuery(new URLSearchParams("folder=3"));
    expect(filesWhere(base)).toEqual({ state: "ready", folder_key: 3 });
    expect(filesWhere({ ...base, folder: null })).toEqual({ state: "ready", folder_key: 0 });
    expect(filesWhere({ ...base, q: "rocket", everywhere: true, kinds: ["image", "video"], usage: "unused" }))
      .toEqual({ state: "ready", search_text: { like: "rocket" }, kind: ["image", "video"], is_used: 0 });
  });

  it("shows the thumbnail format, else the original of an image, and nothing for a PDF", () => {
    const f = { formats: JSON.stringify({ thumbnail: { url: "https://cdn/media/thumbnail_a.png" } }), url: "https://cdn/media/a.png", mime: "image/png" };
    expect(thumbOf(f)).toBe("https://cdn/media/thumbnail_a.png");
    expect(thumbOf({ ...f, formats: null })).toBe("https://cdn/media/a.png");
    expect(thumbOf({ ...f, mime: "application/pdf" })).toBeNull();
  });

  it("builds Strapi's file object with full addresses", () => {
    const o = strapiFile({ id: "38", name: "LaunchPad.jpg", url: "https://cdn/media/LaunchPad_1.jpg", formats: null, mime: "image/jpeg", ext: ".jpg", width: 1920, height: 967 } as unknown as FileRow);
    expect(o).toMatchObject({ id: 38, url: "https://cdn/media/LaunchPad_1.jpg", provider: "local", formats: null });
  });
});

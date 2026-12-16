import { editPath, type ContentType } from "./contentTypes";

/*
 * Translations (chunk 07): the worklist's states and the routes between the worklist, the
 * side-by-side screen and the edit view's create-locale screen.
 * Spec: agents/chunks/07-translations/notes/ (worklist-and-outdated.md, side-by-side.md).
 */

export type TranslationState = "missing" | "not_translated" | "no_source" | "outdated" | "up_to_date";

/** What the worklist lists: everything but up to date. */
export const TODO_STATES: readonly TranslationState[] = ["missing", "not_translated", "outdated", "no_source"];

export const STATE_LABEL: Record<TranslationState, string> = {
  missing: "Missing",
  not_translated: "Not translated",
  no_source: "No source",
  outdated: "Outdated",
  up_to_date: "Up to date",
};

/** Badge colours, in Strapi's pill style (status.tsx's neighbours). */
export const STATE_CLASS: Record<TranslationState, string> = {
  missing: "border-neutral-200 bg-neutral-100 text-neutral-700",
  not_translated: "border-[#b8e1ff] bg-[#eaf5ff] text-[#0c75af]",
  no_source: "border-red-200 bg-red-50 text-red-700",
  outdated: "border-amber-300 bg-amber-50 text-amber-800",
  up_to_date: "border-[#c6f0c2] bg-[#eafbe7] text-[#2f6846]",
};

/** `/content-manager/…/:documentId/translate?locale=fr&from=en` (side-by-side.md). */
export function translatePath(t: ContentType, documentId: string, locale: string, from?: string | null) {
  const q = new URLSearchParams({ locale });
  if (from) q.set("from", from);
  return t.kind === "single"
    ? `/content-manager/single-types/${t.key}/translate?${q}`
    : `/content-manager/collection-types/${t.key}/${documentId}/translate?${q}`;
}

/** The edit view in a locale the entry lacks: its create-locale screen, filled in from `fill`. */
export function createLocalePath(t: ContentType, documentId: string, locale: string, fill?: string | null) {
  const p = editPath(t, documentId, locale);
  return fill ? `${p}${p.includes("?") ? "&" : "?"}fill=${encodeURIComponent(fill)}` : p;
}

/** The plain text of a value: blocks JSON as its words. */
export function plainText(v: unknown, kind: string): string {
  if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return "";
  if (kind !== "blocks") return String(v);
  try {
    const words: string[] = [];
    const walk = (n: unknown) => {
      if (!n || typeof n !== "object") return;
      const o = n as { text?: unknown; children?: unknown[] };
      if (typeof o.text === "string") words.push(o.text);
      if (Array.isArray(o.children)) o.children.forEach(walk);
      if (Array.isArray(n)) (n as unknown[]).forEach(walk);
    };
    walk(JSON.parse(String(v)));
    return words.join(" ");
  } catch { return String(v); }
}

/** The new text with the words that weren't in the old one marked (a word-level LCS). */
export function wordDiff(before: string, after: string): { text: string; added: boolean }[] {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  if (a.length * b.length > 250_000) return [{ text: after, added: false }];
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  }
  const out: { text: string; added: boolean }[] = [];
  let i = 0; let j = 0;
  const push = (text: string, added: boolean) => {
    const last = out[out.length - 1];
    if (last && last.added === added) last.text += text; else out.push({ text, added });
  };
  while (j < b.length) {
    if (i < a.length && a[i] === b[j]) { push(b[j]!, false); i++; j++; }
    else if (i < a.length && dp[i + 1]![j]! >= dp[i]![j + 1]!) i++;
    else { push(b[j]!, !/^\s+$/.test(b[j]!)); j++; }
  }
  return out;
}


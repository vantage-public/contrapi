import type { ContentType } from "./contentTypes";

/*
 * Preview (chunk 11): the entry on the site itself, beside its form. `preview_entry` answers the
 * site's preview address and the entry's path; the site's own handler checks the secret, turns
 * its draft mode on or off and redirects to the path (LaunchPad's /api/preview).
 * Spec: agents/chunks/11-preview/notes/preview.md
 */

export type PreviewStatus = "draft" | "published";

/** What `preview_entry` answers. */
export type PreviewTarget = {
  state: "ready" | "off" | "no_page" | "no_slug";
  path?: string | null;
  url?: string | null;
};

/** The address the frame opens, or null while there is nothing to show. */
export function previewSrc(target: PreviewTarget | null, status: PreviewStatus): string | null {
  if (target?.state !== "ready" || !target.url || !target.path) return null;
  let u: URL;
  try { u = new URL(target.url); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  u.searchParams.set("url", target.path);
  u.searchParams.set("status", status);
  return u.toString();
}

/** The preview page of an entry; `status` only for the published version (the draft is the
 *  default), `list` the list the entry was opened from, for the way back. */
export function previewPath(t: ContentType, documentId: string, locale: string, status: PreviewStatus = "draft", list?: string | null) {
  const q = new URLSearchParams();
  if (t.localized) q.set("locale", locale);
  if (status === "published") q.set("status", status);
  if (list) q.set("list", list);
  const qs = q.toString();
  const base = t.kind === "single"
    ? `/content-manager/single-types/${t.key}/preview`
    : `/content-manager/collection-types/${t.key}/${documentId}/preview`;
  return qs ? `${base}?${qs}` : base;
}

/** Why the edit view's button is disabled, or null when it opens the preview. */
export function previewBlocked(target: PreviewTarget, dirty: boolean): string | null {
  if (dirty) return "Please save to open the preview";
  if (target.state === "no_slug") return "Add a slug and save to open the preview";
  return null;
}

/** Strapi's two frame sizes. */
export const DEVICES = {
  desktop: { label: "Desktop", width: "100%", height: "100%" },
  mobile: { label: "Mobile", width: "375px", height: "667px" },
} as const;
export type Device = keyof typeof DEVICES;

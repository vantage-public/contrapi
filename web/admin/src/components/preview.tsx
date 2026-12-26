import { Eye } from "lucide-react";
import { useEffect, useState } from "react";
import type { ContentType } from "../contentTypes";
import { useDb } from "../db";
import { previewBlocked, type PreviewStatus, type PreviewTarget } from "../preview";
import { refusalText } from "./edit/form";
import { Tip } from "./ui";

export type PreviewAnswer = {
  target: PreviewTarget | null;
  error: string | null;
  /** The `stamp` this answer was asked with: the frame reloads when a newer one arrives. */
  stamp: string;
};

/**
 * Where the site shows this version of the entry (preview_entry). Asked again when `stamp`
 * changes; the last answer stays until the new one is there, so nothing flickers.
 */
export function usePreviewTarget(t: ContentType, documentId: string, locale: string, status: PreviewStatus, stamp: string, skip = false): PreviewAnswer | null {
  const db = useDb();
  const [answer, setAnswer] = useState<PreviewAnswer | null>(null);
  useEffect(() => {
    if (skip) return;
    let current = true;
    void db.run.preview_entry.start({ type: t.key, document_id: documentId, status, ...(t.localized ? { locale } : {}) }).done.then((o) => {
      if (!current) return;
      setAnswer(o.ok
        ? { target: o.value as PreviewTarget, error: null, stamp }
        : { target: null, error: refusalText(o.error.message), stamp });
    });
    return () => { current = false; };
  }, [db, t.key, t.localized, documentId, locale, status, stamp, skip]);
  return answer;
}

/**
 * The edit view's Preview panel (Strapi's PreviewSidePanel): "Open preview", disabled until the
 * form is saved. Not shown for types without a page on the site, or when no site is set up.
 */
export function PreviewPanel({ t, documentId, locale, stamp, dirty, onOpen }: {
  t: ContentType; documentId: string; locale: string; stamp: string; dirty: boolean; onOpen: () => void;
}) {
  const target = usePreviewTarget(t, documentId, locale, "draft", stamp)?.target;
  if (!target || target.state === "off" || target.state === "no_page") return null;
  const blocked = previewBlocked(target, dirty);
  return (
    <section aria-label="Preview" className="rounded-md bg-neutral-0 p-4 shadow-sm">
      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">Preview</h2>
      <Tip label={blocked ?? "See this entry on the site, beside its form"}>
        <span>
          <button type="button" disabled={blocked !== null} onClick={onOpen}
            className="flex w-full items-center justify-center gap-2 rounded border border-neutral-200 bg-neutral-0 px-4 py-2 font-semibold text-neutral-800 hover:border-neutral-500 disabled:cursor-not-allowed disabled:opacity-50">
            <Eye size={14} /> Open preview
          </button>
        </span>
      </Tip>
    </section>
  );
}

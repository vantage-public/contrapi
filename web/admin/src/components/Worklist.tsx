import type { ReactNode } from "react";
import { Link } from "react-router";
import { findType, editPath } from "../contentTypes";
import { useDb } from "../db";
import { relativeDate, shortDate } from "../format";
import { Tip } from "./ui";

/*
 * The building blocks of the worklists (chunk 09): Home's sections and the To publish queue.
 * Rows come from the server (entry_queue, translation_todo); nothing here filters or sorts.
 * Spec: agents/chunks/09-editorial-roles/notes/worklists.md, mockups/home.html,
 * mockups/review-queue.html.
 */

/** One entry_queue row as the screens read it. */
export type QueueRow = {
  id: string;
  type?: string | null;
  row_id?: number | string | null;
  document_id?: string | null;
  locale?: string | null;
  title?: string | null;
  status?: string | null;
  has_draft_and_publish?: boolean | null;
  created_by_id?: string | null;
  created_by_name?: string | null;
  updated_by_id?: string | null;
  updated_by_name?: string | null;
  content_updated_at?: string | null;
  // Chunk 12: the review stage and assignee (types in a review workflow; null otherwise).
  review_stage_id?: number | null;
  review_stage_name?: string | null;
  review_stage_color?: string | null;
  assignee_id?: string | null;
  assignee_name?: string | null;
  stage_changed_at?: string | null;
  stage_changed_by_name?: string | null;
  ready_to_publish?: boolean | null;
};

/** "article:1": the content row behind a queue row, as record_actions keys it. */
export const rowKey = (r: QueueRow) => `${r.type}:${String(r.row_id ?? "")}`;

export function Section({ title, count, link, note, children }: {
  title: string; count?: number | null; link?: { to: string; label: string }; note?: ReactNode; children: ReactNode;
}) {
  return (
    <section className="min-w-0">
      <div className="mb-2 flex items-end justify-between gap-4">
        <h2 className="flex items-center gap-2 text-base font-semibold text-neutral-800">
          {title}
          {count !== undefined && count !== null && (
            <span className="rounded-full border border-neutral-200 px-2 text-xs font-semibold text-neutral-600">{count}</span>
          )}
        </h2>
        {link && <Link to={link.to} className="text-sm font-semibold text-primary-600 underline-offset-2 hover:underline">{link.label}</Link>}
      </div>
      {children}
      {note && <p className="mt-2 text-sm text-neutral-600">{note}</p>}
    </section>
  );
}

export function WorkTable({ headers, children, minWidth = "36rem" }: { headers: { label: string; className?: string }[]; children: ReactNode; minWidth?: string }) {
  return (
    <div className="overflow-x-auto rounded border border-neutral-150 bg-neutral-0">
      <table className="w-full border-collapse text-left" style={{ minWidth }}>
        <thead>
          <tr className="border-b border-neutral-150 bg-neutral-100 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
            {headers.map((h, i) => <th key={i} className={`px-3 py-2 ${h.className ?? ""}`}>{h.label}</th>)}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function LocaleChip({ code }: { code: string | null | undefined }) {
  if (!code) return <span className="text-neutral-500">-</span>;
  return <span className="rounded border border-neutral-200 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-neutral-600">{code}</span>;
}

export function EmptyBox({ title, text, children }: { title?: string; text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded border border-dashed border-neutral-200 bg-neutral-0 px-6 py-8 text-center">
      {title && <p className="font-semibold text-neutral-800">{title}</p>}
      <p className="text-sm text-neutral-600">{text}</p>
      {children}
    </div>
  );
}

/** A section that couldn't load: the server's words, and Try again (reconnects and re-reads). */
export function LoadError({ what, error }: { what: string; error: string }) {
  const db = useDb();
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded border-2 border-neutral-800 bg-neutral-0 px-4 py-3 text-neutral-800">
      <span>Couldn't load {what}: {error}</span>
      <button type="button" onClick={() => void db.reconnect()} className="rounded border border-neutral-200 px-3 py-1 text-sm font-semibold hover:border-neutral-500">
        Try again
      </button>
    </div>
  );
}

/** The entry's edit view. */
export function entryHref(r: QueueRow) {
  const t = findType(r.type ?? undefined);
  if (!t || !r.document_id) return "/";
  return editPath(t, r.document_id, r.locale ?? "");
}

export const typeLabel = (r: { type?: string | null }) => findType(r.type ?? undefined)?.displayName ?? r.type ?? "";

/** "17 Feb 2026 · by you" / "17 Feb 2026 · Arthur Author" (`relative`: "2 hours ago · …"). */
export function edited(r: QueueRow, me: string | null, relative = false) {
  const when = relative ? relativeDate(r.content_updated_at) : shortDate(r.content_updated_at);
  const who = r.updated_by_id && r.updated_by_id === me ? "by you" : r.updated_by_name ?? "";
  return (
    <Tip label={r.content_updated_at ? new Date(r.content_updated_at).toLocaleString() : ""}>
      <span>{when}{who ? ` · ${who}` : ""}</span>
    </Tip>
  );
}

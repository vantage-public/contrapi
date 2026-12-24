import { ArrowLeft, Info, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { relativeDate } from "../format";
import {
  displayValue, eventText, groupPreview, missingRelationsText, versionDate, type Preview, type PreviewField, type VersionRow,
} from "../history";
import { ConfirmShell } from "./edit/publish";
import { StatusBadge, Tip } from "./ui";

/*
 * The History page's pieces (chunk 13), driven by props only so /gallery can show every state:
 * the header, the Versions list and its cards, the read-only preview, the restore dialog, the
 * empty and error states. Spec: agents/chunks/13-content-history/mockups/history.html (approved).
 */

const btn = "flex items-center gap-1.5 rounded px-4 py-1.5 font-semibold";

/** ← Back, the version's date, "Starter (Plan), in English (en)", the locale picker and Restore. */
export function HistoryHeader({
  title, subtitle, onBack, picker, restore,
}: {
  title: string; subtitle: string; onBack: () => void; picker?: ReactNode;
  restore?: { disabled: boolean; hint?: string; onRestore: () => void };
}) {
  const button = restore && (
    <button type="button" disabled={restore.disabled} onClick={restore.onRestore}
      className={`${btn} bg-primary-600 text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50`}>
      <RotateCcw size={14} /> Restore
    </button>
  );
  return (
    <div>
      <button type="button" onClick={onBack} className="mb-3 flex items-center gap-1 text-sm font-semibold text-primary-600 hover:underline">
        <ArrowLeft size={14} /> Back
      </button>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-[2rem] leading-tight font-semibold text-neutral-800">{title}</h1>
          <p className="mt-1 text-neutral-600">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          {picker}
          {button && (restore!.disabled && restore!.hint ? <Tip label={restore!.hint}><span>{button}</span></Tip> : button)}
        </div>
      </div>
    </div>
  );
}

/** One version: date (current), status, what happened, when and by whom, what changed. */
export function VersionCard({ v, current, selected, restoredFromAt, onSelect }: {
  v: VersionRow; current: boolean; selected: boolean; restoredFromAt?: string | null; onSelect: () => void;
}) {
  const who = v.author_name ? ` by ${v.author_name}` : "";
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      className={`w-full rounded border bg-neutral-0 px-3 py-2 text-left transition-colors ${
        selected ? "border-primary-600 ring-1 ring-primary-600" : "border-neutral-200 hover:border-neutral-500"
      }`}
    >
      <span className="block font-semibold text-neutral-800">{versionDate(v.taken_at)}{current ? " (current)" : ""}</span>
      <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-neutral-800">
        {v.status && <StatusBadge status={v.status} />}
        {eventText(v.event, restoredFromAt)}
      </span>
      <span className="mt-1 block text-sm text-neutral-600">{relativeDate(v.taken_at)}{who}</span>
      {v.event === "saved" && v.changed_fields && (
        <span title={v.changed_fields} className="mt-1 line-clamp-2 text-sm text-neutral-600">Changed: {v.changed_fields}</span>
      )}
    </button>
  );
}

/** The Versions sidebar: newest first, one scrolling list; loading skeletons, "Show more". */
export function VersionsList({ rows, loading, selectedId, newestId, restoredDates, onSelect, onMore, error, onRetry }: {
  rows: readonly (VersionRow | undefined)[]; loading: boolean; selectedId: string | null; newestId: string | null;
  restoredDates: Record<string, string | null>; onSelect: (id: string) => void; onMore?: () => void;
  error?: string | null; onRetry?: () => void;
}) {
  return (
    <aside aria-label="Versions" className="flex min-h-0 flex-col gap-2">
      <h2 className="text-xs font-semibold tracking-wide text-neutral-600 uppercase">Versions</h2>
      {error ? (
        <div role="alert" className="rounded border border-dashed border-neutral-200 p-4 text-center text-neutral-800">
          <p>Couldn't load the history.</p>
          {onRetry && <button type="button" onClick={onRetry} className={`${btn} mx-auto mt-2 border border-neutral-200 bg-neutral-0 hover:border-neutral-500`}>Try again</button>}
        </div>
      ) : (
        <ol className="flex flex-col gap-2">
          {rows.map((v, i) => (
            <li key={v?.id ?? `pending-${i}`}>
              {v ? (
                <VersionCard v={v} current={v.id === newestId} selected={v.id === selectedId}
                  restoredFromAt={v.restored_from ? restoredDates[v.restored_from] : null} onSelect={() => onSelect(v.id)} />
              ) : <CardSkeleton />}
            </li>
          ))}
          {loading && rows.length === 0 && [0, 1, 2].map((i) => <li key={`s${i}`}><CardSkeleton /></li>)}
        </ol>
      )}
      {onMore && !error && (
        <button type="button" onClick={onMore} className="text-sm font-semibold text-primary-600 hover:underline">Show older versions</button>
      )}
      <p className="text-xs text-neutral-500">Versions are kept for 90 days after they stop being current; the current one always.</p>
    </aside>
  );
}

function CardSkeleton() {
  return <div aria-hidden className="h-20 animate-pulse rounded border border-neutral-150 bg-neutral-100" />;
}

function Tag({ children }: { children: ReactNode }) {
  return <span className="rounded border border-dashed border-neutral-500 px-1.5 text-[11px] font-semibold text-neutral-800">{children}</span>;
}

function ReadOnlyField({ f, label }: { f: PreviewField; label: string }) {
  const text = displayValue(f.kind, f.value, f.title);
  const multi = f.kind === "text" || f.kind === "blocks" || f.kind === "json";
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-center gap-2 text-sm font-semibold text-neutral-800">
        {label}
        {f.changed && <Tag>Changed</Tag>}
        {f.added && <Tag>New field</Tag>}
      </span>
      <div className={`rounded border border-neutral-200 bg-neutral-100 px-3 py-1.5 text-neutral-800 ${multi ? "min-h-16 whitespace-pre-wrap" : "min-h-9 truncate"}`}>
        {text || <span className="text-neutral-500"> </span>}
      </div>
    </div>
  );
}

/** The selected version, read-only, laid out as the edit form groups it. */
export function PreviewPane({ preview, loading, error, onRetry, notice }: {
  preview: Preview | null; loading: boolean; error: string | null; onRetry?: () => void; notice?: ReactNode;
}) {
  if (error) {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 rounded border border-dashed border-neutral-200 px-6 py-12 text-neutral-800">
        <p>Couldn't show this version.</p>
        <p className="text-sm text-neutral-600">{error}</p>
        {onRetry && <button type="button" onClick={onRetry} className={`${btn} border border-neutral-200 bg-neutral-0 hover:border-neutral-500`}>Try again</button>}
      </div>
    );
  }
  if (loading || !preview) {
    return (
      <div aria-label="Loading" className="flex flex-col gap-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded bg-neutral-100" />)}
      </div>
    );
  }
  const sections = groupPreview(preview.fields);
  return (
    <div className="flex flex-col gap-4">
      {notice}
      {sections.map((s) => s.kind === "field" ? (
        <ReadOnlyField key={s.field.path} f={s.field} label={s.field.label} />
      ) : (
        <section key={s.key} className="rounded border border-neutral-200 p-4">
          <h3 className="mb-3 font-semibold text-neutral-800">
            {s.label}{s.items.length > 1 || s.items[0]?.label ? ` (${s.items.length})` : ""}
          </h3>
          <div className="flex flex-col gap-3">
            {s.items.map((it) => it.label && it.fields.length === 1 ? (
              // A list item with one field (a perk's text): one line, "1 · Basic analytics".
              <div key={it.key} className="flex items-center gap-2 rounded border border-neutral-200 bg-neutral-100 px-3 py-1.5 text-neutral-800">
                <span className="min-w-0 flex-1 truncate">{it.label} · {displayValue(it.fields[0]!.kind, it.fields[0]!.value, it.fields[0]!.title)}</span>
                {it.fields[0]!.changed && <Tag>Changed</Tag>}
                {it.fields[0]!.added && <Tag>New field</Tag>}
              </div>
            ) : (
              <div key={it.key} className={it.label ? "rounded border border-neutral-150 p-3" : ""}>
                {it.label && <p className="mb-2 text-sm font-semibold text-neutral-600">{it.label}</p>}
                <div className="flex flex-col gap-3">
                  {it.fields.map((f) => <ReadOnlyField key={f.path} f={f} label={f.short} />)}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
      {preview.unknown.length > 0 && (
        <section className="rounded border border-neutral-200 p-4">
          <h3 className="font-semibold text-neutral-800">Unknown fields</h3>
          <p className="mb-3 text-sm text-neutral-600">These fields were removed from the content type and won't be restored.</p>
          <div className="flex flex-col gap-3">
            {preview.unknown.map((u) => (
              <ReadOnlyField key={u.path} f={{ ...u, kind: "string", changed: false, added: false }} label={u.label} />
            ))}
          </div>
        </section>
      )}
      {(preview.missing_relations > 0 || preview.missing_assets > 0) && (
        <p className="text-sm text-neutral-600">
          {[
            preview.missing_relations > 0 && `${missingRelationsText(preview.missing_relations)} and won't be restored.`,
            preview.missing_assets > 0 && `${preview.missing_assets} missing assets will be left out.`,
          ].filter(Boolean).join(" ")}
        </p>
      )}
    </div>
  );
}

/** A line above the preview: "This is the current version.", "That version is no longer kept…". */
export function HistoryNotice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return (
    <p role="status" className={`flex items-center gap-2 rounded border px-3 py-2 text-sm ${
      tone === "warn" ? "border-[#f5d9a8] bg-[#fdf4dc] text-neutral-800" : "border-neutral-200 bg-neutral-100 text-neutral-800"
    }`}>
      <Info size={14} className="shrink-0" /> {children}
    </p>
  );
}

/** Restore this version? (mockups/history.html, state 3). */
export function RestoreDialog({ published, missing, pending, onCancel, onConfirm }: {
  published: boolean; missing?: string | null; pending: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <ConfirmShell title="Restore this version?" confirmLabel="Restore" pendingLabel="Restoring…" pending={pending} error={null}
      onCancel={onCancel} onConfirm={onConfirm}>
      <p>
        Your draft will be replaced by this version.
        {published && " The published entry stays as it is until you publish again."}
      </p>
      {missing && <p className="text-sm text-neutral-600">{missing}</p>}
    </ConfirmShell>
  );
}

/** No versions yet (rare: the creating actions and the baseline write one). */
export function EmptyHistory({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded border border-dashed border-neutral-200 px-6 py-16 text-center">
      <p className="font-semibold text-neutral-800">No versions yet</p>
      <p className="text-neutral-600">A version is kept each time this entry is saved, published, unpublished or restored.</p>
      <button type="button" onClick={onBack} className={`${btn} mt-2 border border-neutral-200 bg-neutral-0 text-neutral-800 hover:border-neutral-500`}>
        Back to the entry
      </button>
    </div>
  );
}

/** The page's two columns: the preview, and the Versions sidebar on wide screens. */
export function HistoryLayout({ header, main, side }: { header: ReactNode; main: ReactNode; side: ReactNode }) {
  return (
    <div className="@container px-10 py-8">
      {header}
      <div className="mt-6 grid gap-6 @xl:grid-cols-[minmax(0,1fr)_14rem] @5xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 rounded-md bg-neutral-0 p-6 shadow-sm">{main}</div>
        <div className="@xl:sticky @xl:top-4 @xl:max-h-[calc(100vh-2rem)] @xl:self-start @xl:overflow-auto">{side}</div>
      </div>
    </div>
  );
}

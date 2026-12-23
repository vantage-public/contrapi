import { Dialog } from "@ark-ui/react/dialog";
import { Menu } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { Check, Ellipsis, FileAudio, FileText, FileVideo, Folder, Image as ImageIcon, X } from "lucide-react";
import type { ReactNode } from "react";
import { has, type Person } from "../../person";
import { extLabel, formatBytes, kindOf, middleTruncate, thumbOf, type FileRow, type FolderRow } from "../../media";

/* Shared pieces of the Media Library screens (chunk 08): thumbnails, cards, a dialog shell,
 * and what the signed-in person may do (the server checks every write again). */

/** What this person may do in the library (agents/chunks/08-media-library/notes/access.md). */
export function mediaRights(p: Person | null) {
  const any = has(p, "super_admin") || has(p, "editor");
  const upload = any || has(p, "author") || has(p, "translator");
  const own = (f: { created_by_id: string | null }) => p?.id !== null && p?.id !== undefined && f.created_by_id === p.id;
  return {
    upload,
    any,
    readOnly: !upload,
    mayEdit: (f: { created_by_id: string | null }) => any || (upload && own(f)),
    mayDelete: (f: { created_by_id: string | null }) => any || (has(p, "author") && own(f)),
    mayDeleteAny: any || has(p, "author"),
  };
}
export type MediaRights = ReturnType<typeof mediaRights>;

export function KindIcon({ mime, size = 28 }: { mime: string | null; size?: number }) {
  const k = kindOf(mime);
  const Icon = k === "video" ? FileVideo : k === "audio" ? FileAudio : k === "image" ? ImageIcon : FileText;
  return <Icon size={size} className="text-neutral-500" aria-hidden />;
}

/** The picture of a file from its stored address, or an icon by kind. */
export function FileThumb({ file, className = "h-28" }: { file: FileRow; className?: string }) {
  const src = thumbOf(file);
  return (
    <div className={`relative flex items-center justify-center overflow-hidden bg-[repeating-conic-gradient(#f0f0f5_0_25%,#fff_0_50%)] bg-[length:16px_16px] ${className}`}>
      {src ? (
        <img src={src} alt={file.alternative_text ?? ""} loading="lazy" className="max-h-full max-w-full object-contain" />
      ) : (
        <div className="flex flex-col items-center gap-1">
          <KindIcon mime={file.mime} />
          <span className="text-[10px] font-semibold uppercase text-neutral-500">{extLabel(file)}</span>
        </div>
      )}
    </div>
  );
}

/** One file in a grid: picture, name (shortened in the middle), type and size, dots, checkbox, menu. */
export function FileCard({
  file, selected, active, onSelect, onOpen, menu, checkable = true, badge, draggable, onDragStart,
}: {
  file: FileRow;
  selected: boolean;
  active?: boolean;
  onSelect?: (on: boolean) => void;
  onOpen: () => void;
  menu?: ReactNode;
  checkable?: boolean;
  badge?: ReactNode;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
}) {
  const name = file.name ?? "Untitled";
  const noAlt = !file.alternative_text && kindOf(file.mime) === "image";
  const unused = file.is_used === 0;
  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      className={`group relative flex flex-col overflow-hidden rounded-md border bg-neutral-0 shadow-sm ${
        selected ? "border-primary-600 ring-2 ring-primary-200" : active ? "border-primary-600" : "border-neutral-150 hover:border-neutral-200"
      }`}
    >
      <button type="button" onClick={onOpen} className="text-left" aria-label={`Open ${name}`}>
        <FileThumb file={file} />
      </button>
      {checkable && onSelect && (
        <label className={`absolute left-2 top-2 flex h-5 w-5 items-center justify-center rounded border bg-neutral-0 ${selected ? "border-primary-600 bg-primary-600 text-white" : "border-neutral-200 opacity-0 group-hover:opacity-100 focus-within:opacity-100"}`}>
          <input type="checkbox" className="sr-only" checked={selected} onChange={(e) => onSelect(e.target.checked)} aria-label={`Select ${name}`} />
          {selected && <Check size={12} />}
        </label>
      )}
      {badge && <div className="absolute left-2 top-2">{badge}</div>}
      {menu && <div className="absolute right-1.5 top-1.5">{menu}</div>}
      <div className="flex flex-col gap-0.5 border-t border-neutral-150 px-2.5 py-2">
        <span title={name} className="truncate text-xs font-semibold text-neutral-800">{middleTruncate(name, 22)}</span>
        <span className="flex items-center gap-1.5 text-[11px] text-neutral-600">
          <span className="truncate">{[extLabel(file), formatBytes(file.size_bytes)].filter(Boolean).join(" · ")}{file.width && file.height ? ` · ${file.width}×${file.height}` : ""}</span>
          {noAlt && <span title="No alternative text" aria-label="No alternative text" className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />}
          {unused && <span title="Not used anywhere" aria-label="Not used anywhere" className="h-2 w-2 shrink-0 rounded-full bg-neutral-300" />}
        </span>
      </div>
    </div>
  );
}

/** A folder card: icon, name, what is inside. */
export function FolderCard({ folder, onOpen, selected, onSelect, onDropFiles, dropping }: {
  folder: FolderRow;
  onOpen: () => void;
  selected?: boolean;
  onSelect?: (on: boolean) => void;
  onDropFiles?: () => void;
  dropping?: boolean;
}) {
  const files = folder.file_count ?? 0;
  const subs = folder.child_count ?? 0;
  const inside = [subs ? `${subs} folder${subs === 1 ? "" : "s"}` : "", `${files} file${files === 1 ? "" : "s"}`].filter(Boolean).join(", ");
  return (
    <div
      onDragOver={(e) => { if (onDropFiles) e.preventDefault(); }}
      onDrop={(e) => { if (onDropFiles) { e.preventDefault(); onDropFiles(); } }}
      className={`group relative flex items-center gap-3 rounded-md border bg-neutral-0 px-3 py-2.5 shadow-sm ${
        dropping ? "border-primary-600 bg-primary-100" : selected ? "border-primary-600 ring-2 ring-primary-200" : "border-neutral-150 hover:border-neutral-200"
      }`}
    >
      {onSelect && (
        <input type="checkbox" checked={Boolean(selected)} onChange={(e) => onSelect(e.target.checked)} aria-label={`Select folder ${folder.name ?? ""}`}
          className={`h-4 w-4 accent-primary-600 ${selected ? "" : "opacity-0 group-hover:opacity-100 focus:opacity-100"}`} />
      )}
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <Folder size={22} className="shrink-0 text-primary-600" aria-hidden />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-semibold text-neutral-800">{folder.name}</span>
          <span className="text-xs text-neutral-600">{inside}</span>
        </span>
      </button>
    </div>
  );
}

/** A centred dialog with a title bar and a footer. */
export function MediaModal({ title, onClose, children, footer, width = "w-[30rem]", role = "dialog" }: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
  role?: "dialog" | "alertdialog";
}) {
  return (
    <Dialog.Root open onOpenChange={(d) => !d.open && onClose()} role={role} lazyMount unmountOnExit>
      <Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
        <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <Dialog.Content className={`flex max-h-[90vh] max-w-full flex-col rounded-md bg-neutral-0 shadow-xl ${width}`}>
            <div className="flex items-center justify-between gap-3 border-b border-neutral-150 px-5 py-3.5">
              <Dialog.Title className="font-semibold text-neutral-800">{title}</Dialog.Title>
              <Dialog.CloseTrigger aria-label="Close" className="flex h-7 w-7 items-center justify-center rounded text-neutral-600 hover:bg-neutral-100">
                <X size={16} />
              </Dialog.CloseTrigger>
            </div>
            <div className="min-h-0 flex-1 overflow-auto px-5 py-4 text-sm text-neutral-800">{children}</div>
            {footer && <div className="flex items-center justify-between gap-2 border-t border-neutral-150 bg-neutral-100 px-5 py-3">{footer}</div>}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

export type MenuEntry = { label: string; icon?: ReactNode; onSelect: () => void; disabled?: boolean; danger?: boolean };

/** A ⋯ menu (Ark Menu): a card's or a folder's actions. */
export function ActionMenu({ label, entries, trigger }: { label: string; entries: MenuEntry[]; trigger?: ReactNode }) {
  if (entries.length === 0) return null;
  return (
    <Menu.Root positioning={{ placement: "bottom-end" }}>
      <Menu.Trigger aria-label={label} className="flex h-7 w-7 items-center justify-center rounded border border-neutral-150 bg-neutral-0/90 text-neutral-600 hover:bg-neutral-100">
        {trigger ?? <Ellipsis size={14} />}
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content className="z-[60] min-w-44 rounded border border-neutral-150 bg-neutral-0 py-1 text-sm shadow-lg outline-none">
            {entries.map((e) => (
              <Menu.Item key={e.label} value={e.label} disabled={e.disabled} onSelect={e.onSelect}
                className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 data-[highlighted]:bg-primary-100 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40 ${e.danger ? "text-red-600" : "text-neutral-800"}`}>
                {e.icon}{e.label}
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
}

export const btn ="inline-flex items-center gap-1.5 rounded border border-neutral-200 bg-neutral-0 px-3 py-1.5 text-sm font-semibold text-neutral-800 hover:border-neutral-500 disabled:cursor-not-allowed disabled:opacity-50";
export const btnPrimary = "inline-flex items-center gap-1.5 rounded border border-primary-600 bg-primary-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50";
export const btnDanger = "inline-flex items-center gap-1.5 rounded border border-red-600 bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50";
export const inputCls = "w-full rounded border border-neutral-200 bg-neutral-0 px-3 py-2 text-neutral-800 outline-none placeholder:text-neutral-500 focus:border-primary-600 focus:ring-2 focus:ring-primary-200";

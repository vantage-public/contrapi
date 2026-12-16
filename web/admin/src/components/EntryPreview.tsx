import { Dialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { observer } from "@vantage-ui/client/react";
import { X } from "lucide-react";
import type { ContentType } from "../contentTypes";
import type { ContentRow } from "../db";
import { EntryFields } from "./EntryFields";

/** Read-only drawer for a list row, until the edit view arrives (chunk 02). */
export const EntryPreview = observer(({ t, row, onClose }: { t: ContentType; row: ContentRow; onClose: () => void }) => (
  <Dialog.Root open onOpenChange={(d) => !d.open && onClose()}>
    <Portal>
      <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/20" />
      <Dialog.Positioner className="fixed inset-y-0 right-0 z-50 flex">
        <Dialog.Content className="flex h-full w-[28rem] flex-col bg-neutral-0 shadow-xl">
          <div className="flex items-start justify-between border-b border-neutral-150 px-6 py-4">
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase text-neutral-500">{t.displayName}</div>
              <Dialog.Title className="truncate text-lg font-semibold text-neutral-800">
                {String(row[t.titleColumn] ?? "Untitled")}
              </Dialog.Title>
            </div>
            <Dialog.CloseTrigger aria-label="Close" className="rounded p-1 text-neutral-500 hover:bg-neutral-100">
              <X size={18} />
            </Dialog.CloseTrigger>
          </div>
          <div className="flex-1 overflow-auto px-6 py-4">
            <EntryFields t={t} row={row} />
            <p className="mt-6 text-xs text-neutral-500">Editing arrives in the next round.</p>
          </div>
        </Dialog.Content>
      </Dialog.Positioner>
    </Portal>
  </Dialog.Root>
));

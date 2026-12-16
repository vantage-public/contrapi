import { Dialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { Globe, Undo2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { SimpleSelect, Tip } from "./ui";

/*
 * Fill in from another locale (Strapi's FillFromAnotherLocaleAction, chunk 07 Q2): the globe
 * button, its "Confirmation" dialog, and the pending copy shown in place of the component and
 * block fields until Save. Filling changes the form only; Save sends `from_locale`, `filled_at`
 * and the fields, and the server copies the source's trees (create_translation /
 * save_filled_translation). Spec: agents/chunks/07-translations/notes/create-and-fill.md.
 */

/** A fill waiting for Save. */
export type PendingFill = { from: string; filledAt: string; sourceId: string };

export function FillButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <Tip label={disabled ? "No other locale to fill in from" : "Fill in from another locale"}>
      <span>
        <button
          type="button"
          aria-label="Fill in from another locale"
          disabled={disabled}
          onClick={onClick}
          className="flex h-8 w-8 items-center justify-center rounded border border-neutral-200 bg-neutral-0 text-neutral-600 hover:border-neutral-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Globe size={16} />
        </button>
      </span>
    </Tip>
  );
}

/** Strapi's words: "Your current content will be erased and filled by the content of the selected locale:". */
export function FillDialog({
  options, onCancel, onFill,
}: { options: { value: string; label: string }[]; onCancel: () => void; onFill: (code: string) => void }) {
  const [pick, setPick] = useState(options.length === 1 ? options[0]!.value : "");
  return (
    <Dialog.Root open onOpenChange={(d) => !d.open && onCancel()} role="alertdialog">
      <Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
        <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center">
          <Dialog.Content className="w-[28rem] max-w-[calc(100vw-2rem)] rounded-md bg-neutral-0 shadow-xl">
            <Dialog.Title className="border-b border-neutral-150 px-6 py-4 text-center font-semibold text-neutral-800">Confirmation</Dialog.Title>
            <div className="flex flex-col gap-3 px-6 py-5 text-neutral-800">
              <Dialog.Description className="text-center">
                Your current content will be erased and filled by the content of the selected locale:
              </Dialog.Description>
              <label className="flex flex-col gap-1 text-xs font-semibold">
                Locale
                <SimpleSelect ariaLabel="Locale to fill in from" value={pick} onChange={setPick} options={options} placeholder="Select one locale..." />
              </label>
            </div>
            <div className="flex justify-between gap-2 border-t border-neutral-150 bg-neutral-100 px-6 py-3">
              <Dialog.CloseTrigger className="rounded border border-neutral-200 bg-neutral-0 px-4 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500">
                No, cancel
              </Dialog.CloseTrigger>
              <button
                type="button"
                disabled={!pick}
                onClick={() => onFill(pick)}
                className="rounded bg-primary-600 px-4 py-1.5 font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Yes, fill in
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

/** A component or block field while a fill is pending: the source's tree, read-only. */
export function PendingCopy({ from, onUndo, children }: { from: string; onUndo: () => void; children: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-primary-200 bg-primary-100/40 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-1.5 text-primary-700"><Globe size={14} /> Copied from {from} when you save</span>
        <button type="button" onClick={onUndo} className="flex items-center gap-1 font-semibold text-primary-600 hover:underline">
          <Undo2 size={14} /> Undo fill
        </button>
      </div>
      {children}
    </div>
  );
}

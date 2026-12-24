import { Dialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { RadioGroup } from "@ark-ui/react/radio-group";
import { Tabs } from "@ark-ui/react/tabs";
import { TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Tip } from "../ui";

/*
 * Draft & publish in the edit view (agents/chunks/06-draft-publish/notes/web.md): Strapi's
 * Unpublish and Discard changes dialogs, and the Draft | Published tabs.
 */

/** Strapi's "Confirmation" shell: a warning icon, the body, Cancel and a red Confirm. */
export function ConfirmShell({
  title = "Confirmation", children, pending, error, confirmLabel = "Confirm", pendingLabel, onCancel, onConfirm,
}: {
  title?: string; children: ReactNode; pending: boolean; error: string | null;
  confirmLabel?: string; pendingLabel: string; onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <Dialog.Root open onOpenChange={(d) => !d.open && !pending && onCancel()} role="alertdialog">
      <Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
        <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center">
          <Dialog.Content className="w-[26rem] max-w-[calc(100vw-2rem)] rounded-md bg-neutral-0 shadow-xl">
            <Dialog.Title className="border-b border-neutral-150 px-6 py-4 text-center font-semibold text-neutral-800">{title}</Dialog.Title>
            <div className="flex flex-col items-center gap-3 px-6 py-5 text-center text-neutral-800">
              <TriangleAlert size={24} className="text-red-600" />
              {children}
              {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            </div>
            <div className="flex justify-between gap-2 border-t border-neutral-150 bg-neutral-100 px-6 py-3">
              <Dialog.CloseTrigger disabled={pending} className="rounded border border-neutral-200 bg-neutral-0 px-4 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500">
                Cancel
              </Dialog.CloseTrigger>
              <button
                type="button"
                onClick={onConfirm}
                disabled={pending}
                className="rounded bg-red-600 px-4 py-1.5 font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {pending ? pendingLabel : confirmLabel}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

const radio = "flex cursor-pointer items-start gap-2 py-1";
const control =
  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-neutral-500 data-[state=checked]:border-primary-600 data-[state=checked]:after:block data-[state=checked]:after:h-2 data-[state=checked]:after:w-2 data-[state=checked]:after:rounded-full data-[state=checked]:after:bg-primary-600";

/**
 * Unpublishing a Modified entry: keep the draft's changes, or put the published version back on
 * the draft first (`replace_draft`). Keep draft is the default, as in Strapi.
 */
export function UnpublishDialog({
  pending, error, onCancel, onConfirm,
}: { pending: boolean; error: string | null; onCancel: () => void; onConfirm: (replaceDraft: boolean) => void }) {
  const [choice, setChoice] = useState<"keep" | "replace">("keep");
  return (
    <ConfirmShell pending={pending} error={error} pendingLabel="Unpublishing…" onCancel={onCancel} onConfirm={() => onConfirm(choice === "replace")}>
      <Dialog.Description>Are you sure?</Dialog.Description>
      <RadioGroup.Root
        value={choice}
        onValueChange={(d) => setChoice(d.value === "replace" ? "replace" : "keep")}
        className="mt-1 self-stretch text-left"
        aria-label="What happens to the draft"
      >
        <RadioGroup.Item value="keep" className={radio}>
          <RadioGroup.ItemControl className={control} />
          <RadioGroup.ItemText>
            <span className="font-semibold">Keep draft</span>
            <span className="block text-sm text-neutral-600">Unpublish and keep the changes made to the draft.</span>
          </RadioGroup.ItemText>
          <RadioGroup.ItemHiddenInput />
        </RadioGroup.Item>
        <RadioGroup.Item value="replace" className={radio}>
          <RadioGroup.ItemControl className={control} />
          <RadioGroup.ItemText>
            <span className="font-semibold">Replace draft</span>
            <span className="block text-sm text-neutral-600">Unpublish and replace the draft with the published version.</span>
          </RadioGroup.ItemText>
          <RadioGroup.ItemHiddenInput />
        </RadioGroup.Item>
      </RadioGroup.Root>
    </ConfirmShell>
  );
}

/**
 * Before publishing (chunk 03, consistency.md "Publish"): the draft is related to entries that
 * have no published version. Strapi's warning, with our truthful second sentence: nothing is
 * dropped, those relations appear on the live site once their entries are published.
 */
export function DraftRelationsDialog({
  count, entries = 1, pending, error, onCancel, onConfirm,
}: { count: number; entries?: number; pending: boolean; error: string | null; onCancel: () => void; onConfirm: () => void }) {
  const subject = entries === 1 ? "This entry is" : "These entries are";
  const what = count === 1 ? "1 draft entry" : `${count} draft entries`;
  const they = count === 1 ? "It will appear on the live site once that entry is published." : "They will appear on the live site once those entries are published.";
  return (
    <ConfirmShell pending={pending} error={error} pendingLabel="Publishing…" confirmLabel="Publish" onCancel={onCancel} onConfirm={onConfirm}>
      <Dialog.Description>{subject} related to {what}. {they}</Dialog.Description>
    </ConfirmShell>
  );
}

/** Discard changes: the draft goes back to the published version. */
export function DiscardDialog({
  pending, error, onCancel, onConfirm,
}: { pending: boolean; error: string | null; onCancel: () => void; onConfirm: () => void }) {
  return (
    <ConfirmShell pending={pending} error={error} pendingLabel="Discarding…" onCancel={onCancel} onConfirm={onConfirm}>
      <Dialog.Description>
        Are you sure? The draft goes back to the published version; your changes to it, components included, are lost.
      </Dialog.Description>
    </ConfirmShell>
  );
}

/**
 * Draft | Published above the form. The Published tab shows the published version read-only;
 * it is disabled while the entry has never been published.
 */
export function EditTabs({
  value, onChange, published,
}: { value: "draft" | "published"; onChange: (v: "draft" | "published") => void; published: boolean }) {
  const trigger =
    "px-4 py-2 text-xs font-semibold uppercase tracking-wide text-neutral-600 data-[selected]:text-primary-600 data-[selected]:shadow-[inset_0_-2px_0_var(--color-primary-600)] disabled:cursor-not-allowed disabled:opacity-50";
  return (
    <Tabs.Root value={value} onValueChange={(d) => onChange(d.value === "published" ? "published" : "draft")}>
      <Tabs.List aria-label="Version" className="flex border-b border-neutral-150">
        <Tabs.Trigger value="draft" className={trigger}>Draft</Tabs.Trigger>
        {published ? (
          <Tabs.Trigger value="published" className={trigger}>Published</Tabs.Trigger>
        ) : (
          <Tip label="Not published yet">
            <span><Tabs.Trigger value="published" disabled className={trigger}>Published</Tabs.Trigger></span>
          </Tip>
        )}
      </Tabs.List>
    </Tabs.Root>
  );
}

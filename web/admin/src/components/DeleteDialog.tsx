import { Dialog } from "@ark-ui/react/dialog";
import { Portal } from "@ark-ui/react/portal";
import { RadioGroup } from "@ark-ui/react/radio-group";
import { TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { observer } from "@vantage-ui/client/react";
import type { ContentType } from "../contentTypes";
import { useLocales } from "../locales";
import { useDb } from "../db";

export type DeleteRequest = { documentIds: string[]; allLocales: boolean; title?: string };

/**
 * The toast after a delete: what went, and (chunk 03) how many relations of other entries that
 * pointed at it were removed with it (delete_entries' `unlinked`).
 */
export function deletedText(what: string, unlinked: number): string {
  if (unlinked <= 0) return what;
  return `${what}. ${unlinked === 1 ? "1 relation" : `${unlinked} relations`} from other entries removed`;
}

/**
 * Strapi's "Are you sure?" before deleting entries: one entry from the row menu, or the ticked
 * ones from the selection bar. On a localized type it asks which locales go. One run of
 * delete_entries: everything or nothing.
 */
export const DeleteDialog = observer(function DeleteDialog({
  t, locale, request, onClose, onDeleted,
}: {
  t: ContentType;
  locale: string;
  request: DeleteRequest;
  onClose: () => void;
  onDeleted: (deleted: number, unlinked: number) => void;
}) {
  const db = useDb();
  const [scope, setScope] = useState<"locale" | "all">(request.allLocales ? "all" : "locale");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = request.documentIds.length;
  const what = n === 1 ? (request.title ? `“${request.title}”` : "this entry") : `these ${n} entries`;
  const lname = useLocales().name(locale);
  const all = !t.localized || scope === "all";

  // Chunk 09 (Q9): a delete in all languages may take other people's versions; the server
  // names them (check_delete) and the dialog says so before Confirm, which then confirms them.
  type Owner = { locale: string | null; locale_name: string; created_by_name: string };
  const [others, setOthers] = useState<Owner[] | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const docsKey = request.documentIds.join(",");
  useEffect(() => {
    setOthers(null);
    setCheckError(null);
    let live = true;
    void db.run.check_delete.start({ type: t.key, document_ids: request.documentIds, ...(all ? { all_locales: true } : { locale }) })
      .done.then((o) => {
        if (!live) return;
        if (!o.ok) { setCheckError(o.error?.message ?? "This entry can't be deleted"); setOthers([]); return; }
        const docs = (o.value as { documents: { others: Owner[] }[] }).documents ?? [];
        setOthers(docs.flatMap((d) => d.others ?? []));
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, t.key, docsKey, all, locale]);
  const othersText = (others ?? [])
    .map((o) => `${o.locale_name ? `the ${o.locale_name} version` : "the entry"} by ${o.created_by_name}`)
    .join(", ");

  async function confirm() {
    setPending(true);
    setError(null);
    const run = db.run.delete_entries.start({
      type: t.key,
      document_ids: request.documentIds,
      ...(all ? { all_locales: true } : { locale }),
      ...(others && others.length > 0 ? { confirm_others: true } : {}),
    });
    const outcome = await run.done;
    setPending(false);
    if (!outcome.ok) {
      setError(outcome.error?.message ?? "The entries could not be deleted");
      return;
    }
    const v = outcome.value as { documents?: number; unlinked?: number } | undefined;
    onDeleted(v?.documents ?? n, v?.unlinked ?? 0);
  }

  const radio = "flex cursor-pointer items-center gap-2 py-1";
  const control =
    "flex h-4 w-4 items-center justify-center rounded-full border border-neutral-500 data-[state=checked]:border-primary-600 data-[state=checked]:after:block data-[state=checked]:after:h-2 data-[state=checked]:after:w-2 data-[state=checked]:after:rounded-full data-[state=checked]:after:bg-primary-600";

  return (
    <Dialog.Root open onOpenChange={(d) => !d.open && onClose()} role="alertdialog">
      <Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-900/30" />
        <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center">
          <Dialog.Content className="w-[26rem] rounded-md bg-neutral-0 shadow-xl">
            <Dialog.Title className="border-b border-neutral-150 px-6 py-4 text-center font-semibold text-neutral-800">
              Are you sure?
            </Dialog.Title>
            <div className="flex flex-col items-center gap-3 px-6 py-5 text-center text-neutral-800">
              <TriangleAlert size={24} className="text-red-600" />
              <Dialog.Description>
                {t.localized
                  ? `Delete ${what} of ${t.displayName}? Its draft and published versions go.`
                  : `Delete ${what} of ${t.displayName}? It can't be undone.`}
              </Dialog.Description>
              {t.localized && (
                <RadioGroup.Root
                  value={scope}
                  onValueChange={(d) => setScope(d.value === "all" ? "all" : "locale")}
                  className="mt-1 self-stretch text-left"
                >
                  <RadioGroup.Item value="locale" className={radio}>
                    <RadioGroup.ItemControl className={control} />
                    <RadioGroup.ItemText>Only in {lname}</RadioGroup.ItemText>
                    <RadioGroup.ItemHiddenInput />
                  </RadioGroup.Item>
                  <RadioGroup.Item value="all" className={radio}>
                    <RadioGroup.ItemControl className={control} />
                    <RadioGroup.ItemText>In all locales</RadioGroup.ItemText>
                    <RadioGroup.ItemHiddenInput />
                  </RadioGroup.Item>
                </RadioGroup.Root>
              )}
              {others && others.length > 0 && (
                <p role="status" className="self-stretch rounded border border-amber-300 bg-amber-50 px-3 py-2 text-left text-sm text-neutral-800">
                  This also deletes {othersText}.
                </p>
              )}
              {checkError && <p role="alert" className="text-sm text-red-600">{checkError}</p>}
              {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            </div>
            <div className="flex justify-between gap-2 border-t border-neutral-150 bg-neutral-100 px-6 py-3">
              <Dialog.CloseTrigger className="rounded border border-neutral-200 bg-neutral-0 px-4 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500">
                Cancel
              </Dialog.CloseTrigger>
              <button
                type="button"
                onClick={confirm}
                disabled={pending || others === null || checkError !== null}
                className="rounded bg-red-600 px-4 py-1.5 font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {pending ? "Deleting…" : others && others.length > 0 ? "Delete them too" : "Confirm"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
});

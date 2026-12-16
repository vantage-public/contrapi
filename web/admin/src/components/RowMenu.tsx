import { Menu } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { Copy, Ellipsis, ExternalLink, Pencil, Trash2 } from "lucide-react";
import { observer } from "@vantage-ui/client/react";
import type { ContentType } from "../contentTypes";
import { useLocales } from "../locales";

/** A row's ⋯ menu, Strapi's entries: Edit, Open in new tab, Duplicate, Delete. Chunk 09:
 *  Duplicate and Delete only when given (the server says this person may). */
export const RowMenu = observer(function RowMenu({
  t, locale, editHref, onEdit, onDuplicate, onDelete,
}: {
  t: ContentType;
  locale: string;
  editHref: string;
  onEdit: () => void;
  onDuplicate?: () => void;
  onDelete?: (allLocales: boolean) => void;
}) {
  const { name } = useLocales();
  const item = "flex cursor-pointer items-center gap-2 px-3 py-1.5 data-[highlighted]:bg-primary-100 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40";
  return (
    <Menu.Root
      onSelect={(d) => {
        if (d.value === "edit") onEdit();
        else if (d.value === "open") window.open(editHref, "_blank", "noopener");
        else if (d.value === "duplicate") onDuplicate?.();
        else if (d.value === "delete-locale") onDelete?.(false);
        else if (d.value === "delete-all") onDelete?.(true);
      }}
    >
      <Menu.Trigger
        aria-label="Row actions"
        onClick={(e) => e.stopPropagation()}
        className="flex h-7 w-7 items-center justify-center rounded text-neutral-600 hover:bg-neutral-150"
      >
        <Ellipsis size={16} />
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content
            onClick={(e) => e.stopPropagation()}
            className="z-50 min-w-56 rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none"
          >
            <Menu.Item value="edit" className={item}><Pencil size={14} /> Edit</Menu.Item>
            <Menu.Item value="open" className={item}><ExternalLink size={14} /> Open in new tab</Menu.Item>
            {onDuplicate && <Menu.Item value="duplicate" className={item}><Copy size={14} /> Duplicate</Menu.Item>}
            {onDelete && <Menu.Separator className="my-1 border-neutral-150" />}
            {!onDelete ? null : t.localized ? (
              <>
                <Menu.Item value="delete-locale" className={`${item} text-red-600`}>
                  <Trash2 size={14} /> Delete entry ({name(locale)})
                </Menu.Item>
                <Menu.Item value="delete-all" className={`${item} text-red-600`}>
                  <Trash2 size={14} /> Delete entry (all locales)
                </Menu.Item>
              </>
            ) : (
              <Menu.Item value="delete-all" className={`${item} text-red-600`}>
                <Trash2 size={14} /> Delete entry
              </Menu.Item>
            )}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
});

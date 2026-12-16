import { Menu } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { Copy, Ellipsis, ExternalLink, Pencil, Trash2 } from "lucide-react";
import { localeName, type ContentType } from "../contentTypes";

/** A row's ⋯ menu, Strapi's entries. Edit, Open in new tab and Duplicate arrive with chunk 02. */
export function RowMenu({
  t, locale, onDelete,
}: { t: ContentType; locale: string; onDelete: (allLocales: boolean) => void }) {
  const item = "flex cursor-pointer items-center gap-2 px-3 py-1.5 data-[highlighted]:bg-primary-100 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40";
  return (
    <Menu.Root onSelect={(d) => d.value === "delete-locale" ? onDelete(false) : d.value === "delete-all" && onDelete(true)}>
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
            <Menu.Item value="edit" disabled className={item}><Pencil size={14} /> Edit</Menu.Item>
            <Menu.Item value="open" disabled className={item}><ExternalLink size={14} /> Open in new tab</Menu.Item>
            <Menu.Item value="duplicate" disabled className={item}><Copy size={14} /> Duplicate</Menu.Item>
            <Menu.Separator className="my-1 border-neutral-150" />
            {t.localized ? (
              <>
                <Menu.Item value="delete-locale" className={`${item} text-red-600`}>
                  <Trash2 size={14} /> Delete entry ({localeName(locale)} ({locale}))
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
}

import { Menu } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { observer } from "@vantage-ui/client/react";
import { Check, ChevronDown, Plus } from "lucide-react";
import type { ContentRow } from "../db";
import { useLocales } from "../locales";
import { StatusBadge } from "./ui";

/*
 * The edit view's locale switcher (Strapi's LocalePickerAction, chunk 07): every configured
 * locale, default first; an existing version shows its status (Draft / Published / Modified on
 * draft & publish types) and an "Outdated" mark when its source changed since it was last
 * marked translated; a missing one offers "Create French (fr) locale".
 * Spec: agents/chunks/07-translations/notes/create-and-fill.md.
 */

export type SwitcherProps = {
  value: string;
  /** The document's draft (or only) row per locale. */
  versions: readonly ContentRow[];
  draftAndPublish: boolean;
  /** Locales whose translation reads outdated (translation_todo). */
  outdated?: string[];
  onPick: (code: string, exists: boolean) => void;
};

export const LocaleSwitcher = observer(({ value, versions, draftAndPublish, outdated = [], onPick }: SwitcherProps) => {
  const { locales, name } = useLocales();
  const has = (code: string) => versions.find((v) => v.locale === code);
  const item = "flex cursor-pointer items-center gap-2 px-3 py-2 data-[highlighted]:bg-primary-100";
  return (
    <Menu.Root onSelect={(d) => onPick(d.value, Boolean(has(d.value)))}>
      <Menu.Trigger
        aria-label="Locales"
        className="flex items-center gap-2 rounded border border-neutral-200 bg-neutral-0 px-3 py-1.5 text-neutral-800 hover:border-neutral-500"
      >
        {name(value)}
        {outdated.includes(value) && <OutdatedMark />}
        <ChevronDown size={14} className="text-neutral-500" />
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content className="z-50 min-w-64 rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
            <Menu.ItemGroup>
              <Menu.ItemGroupLabel className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">Locales</Menu.ItemGroupLabel>
              {locales.map((l) => {
                const row = has(l.code);
                return (
                  <Menu.Item key={l.code} value={l.code} className={item}>
                    {row ? (
                      <>
                        <span className="w-4">{l.code === value && <Check size={14} className="text-primary-600" />}</span>
                        <span className="flex-1">{l.name}</span>
                        {outdated.includes(l.code) && <OutdatedMark />}
                        {draftAndPublish && <StatusBadge status={row.status} />}
                      </>
                    ) : (
                      <>
                        <Plus size={14} className="w-4 text-primary-600" />
                        <span className="flex-1">Create <span className="font-semibold">{l.name}</span> locale</span>
                      </>
                    )}
                  </Menu.Item>
                );
              })}
            </Menu.ItemGroup>
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
});

export function OutdatedMark() {
  return (
    <span title="The source changed since this translation was last marked translated" className="rounded border border-amber-300 bg-amber-50 px-1.5 text-[11px] font-semibold text-amber-800">
      Outdated
    </span>
  );
}

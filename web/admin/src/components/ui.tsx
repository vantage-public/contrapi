import { Select, createListCollection } from "@ark-ui/react/select";
import { Pagination } from "@ark-ui/react/pagination";
import { Menu } from "@ark-ui/react/menu";
import { Tooltip } from "@ark-ui/react/tooltip";
import { Portal } from "@ark-ui/react/portal";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Settings2 } from "lucide-react";
import type { ReactNode } from "react";
import { observer } from "@vantage-ui/client/react";
import type { ListColumn } from "../contentTypes";
import { useLocales } from "../locales";

/* ---------- Status badge ---------- */

const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "border-[#b8e1ff] bg-[#eaf5ff] text-[#0c75af]" },
  published: { label: "Published", cls: "border-[#c6f0c2] bg-[#eafbe7] text-[#2f6846]" },
  modified: { label: "Modified", cls: "border-[#e0c1f4] bg-[#f6ecfc] text-[#9736e8]" },
};

export function StatusBadge({ status }: { status: unknown }) {
  const s = STATUS[String(status)];
  if (!s) return <span className="text-neutral-500">-</span>;
  return (
    <span className={`inline-block rounded border px-2 py-0.5 text-xs font-semibold ${s.cls}`}>{s.label}</span>
  );
}

/* ---------- Tooltip ---------- */

export function Tip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip.Root openDelay={300} closeDelay={0}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Portal>
        <Tooltip.Positioner>
          <Tooltip.Content className="z-50 rounded bg-neutral-900 px-2 py-1 text-xs text-white">{label}</Tooltip.Content>
        </Tooltip.Positioner>
      </Portal>
    </Tooltip.Root>
  );
}

/* ---------- Locale chips ("Available in") ---------- */

export const LocaleChips = observer(({ locales }: { locales: unknown }) => {
  const { defaultCode: def, name } = useLocales();
  const codes = String(locales ?? "").split(",").filter(Boolean);
  if (codes.length === 0) return <span className="text-neutral-500">-</span>;
  // Default locale first, then the rest in the server's order.
  const ordered = [...codes.filter((c) => c === def), ...codes.filter((c) => c !== def)];
  return (
    <span className="flex gap-1">
      {ordered.map((c) => (
        <Tip key={c} label={`${name(c)}${c === def ? " (default)" : ""}`}>
          <span className="rounded bg-neutral-150 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-neutral-600">{c}</span>
        </Tip>
      ))}
    </span>
  );
});

/* ---------- Generic select (Ark) ---------- */

type Option = { label: string; value: string };

export function SimpleSelect({
  options, value, onChange, ariaLabel, className = "", placeholder, disabled,
}: { options: Option[]; value: string; onChange: (v: string) => void; ariaLabel: string; className?: string; placeholder?: string; disabled?: boolean }) {
  const collection = createListCollection({ items: options });
  return (
    <Select.Root
      collection={collection}
      disabled={disabled}
      value={value ? [value] : []}
      onValueChange={(d) => d.value[0] && onChange(d.value[0])}
      positioning={{ sameWidth: true }}
    >
      <Select.Control>
        <Select.Trigger
          aria-label={ariaLabel}
          className={`flex items-center gap-2 rounded border border-neutral-200 bg-neutral-0 px-3 py-1.5 text-neutral-800 hover:border-neutral-500 ${className}`}
        >
          <Select.ValueText placeholder={placeholder} className="flex-1 text-left" />
          <Select.Indicator><ChevronDown size={14} className="text-neutral-500" /></Select.Indicator>
        </Select.Trigger>
      </Select.Control>
      <Portal>
        <Select.Positioner>
          <Select.Content className="z-[60] rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
            {options.map((o) => (
              <Select.Item
                key={o.value}
                item={o}
                className="flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 data-[highlighted]:bg-primary-100"
              >
                <Select.ItemText>{o.label}</Select.ItemText>
                <Select.ItemIndicator><Check size={14} className="text-primary-600" /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Positioner>
      </Portal>
      <Select.HiddenSelect />
    </Select.Root>
  );
}

/** The list's locale picker: the configured locales, default first (chunk 07). */
export const LocalePicker = observer(({ value, onChange }: { value: string; onChange: (v: string) => void }) => {
  const { locales } = useLocales();
  return (
    <SimpleSelect
      ariaLabel="Locale"
      value={value}
      onChange={onChange}
      options={locales.map((l) => ({ value: l.code, label: l.name }))}
    />
  );
});

export const PAGE_SIZES = [10, 20, 50, 100];

export function PageSizeSelect({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <SimpleSelect
      ariaLabel="Entries per page"
      value={String(value)}
      onChange={(v) => onChange(Number(v))}
      options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
    />
  );
}

/* ---------- Pagination (Ark) ---------- */

export function Pager({
  total, pageSize, page, onPage,
}: { total: number; pageSize: number; page: number; onPage: (p: number) => void }) {
  const item = "flex h-8 min-w-8 items-center justify-center rounded px-2 text-neutral-800 hover:bg-neutral-150 data-[selected]:bg-neutral-0 data-[selected]:font-semibold data-[selected]:text-primary-600 data-[selected]:shadow-sm";
  return (
    <Pagination.Root count={total} pageSize={pageSize} page={page} onPageChange={(d) => onPage(d.page)} className="flex items-center gap-1">
      <Pagination.PrevTrigger className={`${item} disabled:opacity-40`} aria-label="Previous page">
        <ChevronLeft size={16} />
      </Pagination.PrevTrigger>
      <Pagination.Context>
        {(p) =>
          p.pages.map((pg, i) =>
            pg.type === "page" ? (
              <Pagination.Item key={i} {...pg} className={item}>{pg.value}</Pagination.Item>
            ) : (
              <Pagination.Ellipsis key={i} index={i} className="px-1 text-neutral-500">…</Pagination.Ellipsis>
            ),
          )
        }
      </Pagination.Context>
      <Pagination.NextTrigger className={`${item} disabled:opacity-40`} aria-label="Next page">
        <ChevronRight size={16} />
      </Pagination.NextTrigger>
    </Pagination.Root>
  );
}

/* ---------- Column visibility (Ark Menu) ---------- */

export function ColumnsMenu({
  columns, hidden, onToggle, onReset,
}: { columns: ListColumn[]; hidden: string[]; onToggle: (name: string) => void; onReset: () => void }) {
  return (
    <Menu.Root closeOnSelect={false}>
      <Menu.Trigger
        aria-label="View settings"
        className="flex h-8 w-8 items-center justify-center rounded border border-neutral-200 bg-neutral-0 text-neutral-600 hover:border-neutral-500"
      >
        <Settings2 size={16} />
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content className="z-50 min-w-48 rounded border border-neutral-150 bg-neutral-0 py-1 shadow-lg outline-none">
            <div className="flex items-center justify-between px-3 py-1.5">
              <span className="text-xs font-semibold text-neutral-600">Displayed fields</span>
              <button type="button" onClick={onReset} className="text-xs text-primary-600 hover:underline">Reset</button>
            </div>
            {columns.map((c) => (
              <Menu.CheckboxItem
                key={c.name}
                value={c.name}
                checked={!hidden.includes(c.name)}
                onCheckedChange={() => onToggle(c.name)}
                className="flex cursor-pointer items-center gap-2 px-3 py-1.5 data-[highlighted]:bg-primary-100"
              >
                <span className="flex h-4 w-4 items-center justify-center rounded border border-neutral-200 bg-neutral-0">
                  <Menu.ItemIndicator><Check size={12} className="text-primary-600" /></Menu.ItemIndicator>
                </span>
                <Menu.ItemText>{c.label}</Menu.ItemText>
              </Menu.CheckboxItem>
            ))}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
}

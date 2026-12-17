import { Popover } from "@ark-ui/react/popover";
import { Portal } from "@ark-ui/react/portal";
import { ListFilter, X } from "lucide-react";
import { useState } from "react";
import { NO_VALUE, OPERATORS, STATUS_VALUES, chipText, personValue, type Filter, type FilterField, type Op } from "../filters";
import { AssigneePicker } from "../review";
import { SimpleSelect } from "./ui";

/** Strapi's Filters: field → operator → value → Add filter. The chips sit beside the button.
 *  Chunk 12: Review stage (the workflow's stages) and Assignee (a person, "Me" first; or empty). */
export function FiltersPopover({
  fields, filters, onChange, me = null,
}: { fields: FilterField[]; filters: Filter[]; onChange: (f: Filter[]) => void; me?: { id: string; name: string } | null }) {
  const [open, setOpen] = useState(false);
  const [field, setField] = useState("");
  const [op, setOp] = useState<Op | "">("");
  const [value, setValue] = useState("");

  const def = fields.find((f) => f.name === field);
  const ops = def ? OPERATORS[def.kind] : [];

  function pickField(name: string) {
    const d = fields.find((f) => f.name === name);
    setField(name);
    setOp(d ? OPERATORS[d.kind][0]!.op : "");
    setValue(d?.kind === "bool" ? "true" : d?.kind === "status" ? "draft" : d?.kind === "stage" ? d.options?.[0]?.value ?? "" : "");
  }

  const needsValue = !(op && NO_VALUE.includes(op));
  function add() {
    if (!def || !op || (needsValue && value === "")) return;
    onChange([...filters, { field, op, value: needsValue ? value : "" }]);
    setOpen(false);
    setField("");
    setOp("");
    setValue("");
  }

  const input = "w-full rounded border border-neutral-200 px-3 py-1.5 outline-none focus:border-primary-600";

  return (
    <>
      <Popover.Root open={open} onOpenChange={(d) => setOpen(d.open)} positioning={{ placement: "bottom-start" }}>
        <Popover.Trigger className="flex items-center gap-2 rounded border border-neutral-200 bg-neutral-0 px-3 py-1.5 text-neutral-800 hover:border-neutral-500">
          <ListFilter size={14} /> Filters
        </Popover.Trigger>
        <Portal>
          <Popover.Positioner>
            <Popover.Content className="z-50 flex w-72 flex-col gap-2 rounded border border-neutral-150 bg-neutral-0 p-3 shadow-lg outline-none">
              <SimpleSelect
                ariaLabel="Select field"
                placeholder="Select field"
                value={field}
                onChange={pickField}
                options={fields.map((f) => ({ value: f.name, label: f.label }))}
                className="w-full"
              />
              {def && (
                <SimpleSelect
                  ariaLabel="Select filter"
                  value={op}
                  onChange={(v) => setOp(v as Op)}
                  options={ops.map((o) => ({ value: o.op, label: o.label }))}
                  className="w-full"
                />
              )}
              {def?.kind === "bool" && (
                <SimpleSelect ariaLabel="Value" value={value} onChange={setValue} className="w-full"
                  options={[{ value: "true", label: "true" }, { value: "false", label: "false" }]} />
              )}
              {def?.kind === "status" && (
                <SimpleSelect ariaLabel="Value" value={value} onChange={setValue} className="w-full" options={STATUS_VALUES} />
              )}
              {(def?.kind === "text" || def?.kind === "number") && (
                <input
                  aria-label="Value"
                  type={def.kind === "number" ? "number" : "text"}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && add()}
                  className={input}
                />
              )}
              {def?.kind === "stage" && (
                <SimpleSelect ariaLabel="Value" value={value} onChange={setValue} className="w-full"
                  options={(def.options ?? []).map((o) => ({ value: o.value, label: o.label }))} />
              )}
              {def?.kind === "person" && needsValue && (
                <AssigneePicker entry={null} value={value ? value.split("|")[0]! : null} valueName={value ? value.split("|").slice(1).join("|") : null}
                  disabled={false} label="Value" placeholder="Pick a person" meFirst={me}
                  onPick={(id, name) => setValue(id ? personValue(id, name ?? id) : "")} />
              )}
              {def?.kind === "date" && (
                <input aria-label="Value" type="date" value={value} onChange={(e) => setValue(e.target.value)} className={input} />
              )}
              <button
                type="button"
                onClick={add}
                disabled={!def || !op || (needsValue && value === "")}
                className="rounded bg-primary-600 px-3 py-1.5 font-semibold text-white hover:bg-primary-700 disabled:opacity-40"
              >
                Add filter
              </button>
            </Popover.Content>
          </Popover.Positioner>
        </Portal>
      </Popover.Root>
      {filters.map((f, i) => (
        <span key={i} className="flex items-center gap-1 rounded border border-primary-200 bg-primary-100 py-1 pr-1 pl-2 text-primary-700">
          {chipText(f, fields)}
          <button
            type="button"
            aria-label={`Remove filter ${chipText(f, fields)}`}
            onClick={() => onChange(filters.filter((_, j) => j !== i))}
            className="rounded p-0.5 hover:bg-primary-200"
          >
            <X size={12} />
          </button>
        </span>
      ))}
    </>
  );
}

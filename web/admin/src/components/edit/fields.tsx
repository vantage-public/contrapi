import { Field } from "@ark-ui/react/field";
import { Link2, Paperclip, Puzzle, Rows3 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { SimpleSelect } from "../ui";

/** A field's rules as the server describes them (`describe_fields`, lib/content.rhai). */
export type FieldRule = {
  name: string;
  kind: "string" | "text" | "uid" | "int" | "bool" | "blocks" | "enum" | "json" | "component" | "dynamic_zone" | "media" | "relation";
  /** a media field (chunk 08): the kinds it accepts, and whether it holds several files (in order). */
  accepts?: string[];
  multiple?: boolean;
  label: string;
  required: boolean;
  max_length: number | null;
  min_length: number | null;
  target: string | null;
  default: unknown;
  hint: string | null;
  /** enum: the allowed values, in order. */
  values?: string[];
  /** component fields (chunk 04): the component table, single or repeatable, its entity and parent column. */
  component?: string;
  single?: boolean;
  entity?: string;
  /** components: the parent column; a to-one relation (chunk 03): the entry's column it writes. */
  column?: string | null;
  main_field?: string | null;
  /** a dynamic zone (chunk 05): its allowed components, in the picker's order. */
  components?: ZoneComponent[];
};

/** One component a dynamic zone allows, as describe_fields sends it. */
export type ZoneComponent = {
  key: string;
  label: string;
  icon: string;
  category: string;
  entity: string;
  main_field: string | null;
};

/** The hint under a field: its own, else "At least N characters" for a minimum length. */
const hintOf = (rule: FieldRule) => rule.hint ?? (rule.min_length ? `At least ${rule.min_length} characters` : null);

const inputCls = (error?: string | null) =>
  `w-full rounded border bg-neutral-0 px-3 py-2 text-neutral-800 outline-none placeholder:text-neutral-500 focus:border-primary-600 focus:ring-2 focus:ring-primary-200 disabled:bg-neutral-100 disabled:text-neutral-600 ${
    error ? "border-red-600" : "border-neutral-200"
  }`;

/** Label with `*`, the input, then the error (red) or the hint (grey), and a length counter. */
export function FieldShell({
  label, required, hint, error, counter, notice, children, invalid,
}: {
  label: string;
  required?: boolean;
  hint?: string | null;
  error?: string | null;
  counter?: { length: number; max: number } | null;
  notice?: ReactNode;
  children: ReactNode;
  invalid?: boolean;
}) {
  const over = counter ? counter.length > counter.max : false;
  return (
    <Field.Root invalid={Boolean(error) || invalid} className="flex flex-col gap-1">
      <Field.Label className="flex items-center gap-1 text-xs font-semibold text-neutral-800">
        {label}
        {required && <span className="text-red-600" aria-hidden>*</span>}
      </Field.Label>
      {children}
      <div className="flex items-start justify-between gap-3 text-xs">
        <div className="min-w-0">
          {error ? (
            <Field.ErrorText className="text-red-600">{error}</Field.ErrorText>
          ) : hint ? (
            <Field.HelperText className="text-neutral-600">{hint}</Field.HelperText>
          ) : null}
        </div>
        {counter && (
          <span className={`shrink-0 tabular-nums ${over ? "font-semibold text-red-600" : "text-neutral-500"}`}>
            {counter.length} / {counter.max}
          </span>
        )}
      </div>
      {notice && <div className="text-xs">{notice}</div>}
    </Field.Root>
  );
}

type Common = { rule: FieldRule; error?: string | null; disabled?: boolean; notice?: ReactNode };

export function TextField({ rule, value, onChange, error, disabled, notice }: Common & { value: string | null; onChange: (v: string | null) => void }) {
  const v = value ?? "";
  return (
    <FieldShell
      label={rule.label} required={rule.required} hint={hintOf(rule)} error={error} notice={notice}
      counter={rule.max_length ? { length: [...v].length, max: rule.max_length } : null}
    >
      <Field.Input
        value={v}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        className={inputCls(error)}
      />
    </FieldShell>
  );
}

export function TextAreaField({ rule, value, onChange, error, disabled }: Common & { value: string | null; onChange: (v: string | null) => void }) {
  const v = value ?? "";
  return (
    <FieldShell
      label={rule.label} required={rule.required} hint={rule.hint} error={error}
      counter={rule.max_length ? { length: [...v].length, max: rule.max_length } : null}
    >
      <Field.Textarea
        value={v}
        rows={4}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        className={`${inputCls(error)} min-h-24 resize-y`}
      />
    </FieldShell>
  );
}

/** Whole numbers; empty is allowed (null). What isn't a number is kept as typed and sent, so
 *  the server's rule ("Price must be a whole number") answers it. */
export function NumberField({ rule, value, onChange, error, disabled }: Common & { value: unknown; onChange: (v: number | string | null) => void }) {
  const [raw, setRaw] = useState<string | null>(null);
  const shown = raw ?? (value === null || value === undefined ? "" : String(value));
  return (
    <FieldShell label={rule.label} required={rule.required} hint={rule.hint} error={error}>
      <Field.Input
        inputMode="numeric"
        value={shown}
        disabled={disabled}
        onChange={(e) => {
          const t = e.target.value.trim();
          setRaw(e.target.value);
          if (t === "") onChange(null);
          else if (/^-?\d+(\.\d+)?$/.test(t)) onChange(Number(t));
          else onChange(t);
        }}
        onBlur={() => setRaw(null)}
        className={`${inputCls(error)} tabular-nums`}
      />
    </FieldShell>
  );
}

/** Strapi's two-state toggle, False | True, with Clear when the field isn't required. */
export function BooleanToggle({ rule, value, onChange, error, disabled }: Common & { value: boolean | null; onChange: (v: boolean | null) => void }) {
  const seg = (on: boolean, active: boolean) =>
    `px-4 py-1.5 text-xs font-semibold uppercase ${
      active ? (on ? "bg-primary-600 text-white" : "bg-neutral-0 text-neutral-800 shadow-sm") : "text-neutral-500"
    }`;
  return (
    <FieldShell label={rule.label} required={rule.required} hint={rule.hint} error={error}>
      <div className="flex items-center gap-3">
        <div role="radiogroup" aria-label={rule.label} className="inline-flex rounded border border-neutral-200 bg-neutral-100 p-0.5">
          <button type="button" role="radio" aria-checked={value === false} disabled={disabled} onClick={() => onChange(false)} className={`rounded ${seg(false, value === false)}`}>False</button>
          <button type="button" role="radio" aria-checked={value === true} disabled={disabled} onClick={() => onChange(true)} className={`rounded ${seg(true, value === true)}`}>True</button>
        </div>
        {!rule.required && value !== null && !disabled && (
          <button type="button" onClick={() => onChange(null)} className="text-xs text-primary-600 hover:underline">Clear</button>
        )}
      </div>
    </FieldShell>
  );
}

/** For components (chunk 04): a select with "Choose here". */
export function EnumSelect({ rule, options, value, onChange, error, disabled }: Common & { options: string[]; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <FieldShell label={rule.label} required={rule.required} hint={rule.hint} error={error}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 [&>div]:w-full">
          <SimpleSelect
            ariaLabel={rule.label}
            value={value ?? ""}
            placeholder="Choose here"
            onChange={(v) => onChange(v)}
            disabled={disabled}
            options={options.map((o) => ({ value: o, label: o }))}
            className={`w-full ${error ? "!border-red-600" : ""}`}
          />
        </div>
        {!rule.required && value !== null && !disabled && (
          <button type="button" onClick={() => onChange(null)} className="text-xs text-primary-600 hover:underline">Clear</button>
        )}
      </div>
    </FieldShell>
  );
}

/** For components (chunk 04): JSON text with a syntax check as you type. */
export function JsonEditor({ rule, value, onChange, error, disabled }: Common & { value: string | null; onChange: (v: string | null) => void }) {
  const v = value ?? "";
  let syntax: string | null = null;
  if (v.trim() !== "") {
    try { JSON.parse(v); } catch (e) { syntax = `Invalid JSON: ${(e as Error).message}`; }
  }
  return (
    <FieldShell label={rule.label} required={rule.required} hint={rule.hint} error={error ?? syntax}>
      <Field.Textarea
        value={v}
        rows={6}
        spellCheck={false}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        className={`${inputCls(error ?? syntax)} font-mono text-xs`}
      />
    </FieldShell>
  );
}

/* Relation rules (kind "relation", chunk 03) carry their own keys: relations/relationDraft.ts
 * `RelationRule`, rendered by relations/RelationField.tsx, never by FieldFor. */

const PLACEHOLDER = {
  relation: { icon: Link2, text: "Relations arrive with chunk 03" },
  media: { icon: Paperclip, text: "Media arrives with the Media Library (chunk 08)" },
  component: { icon: Puzzle, text: "Components arrive with chunk 04" },
  dynamic_zone: { icon: Rows3, text: "Dynamic zones arrive with chunk 05" },
} as const;

/** A field a later chunk brings, in its place and width, greyed and read-only. */
export function FieldPlaceholder({ label, kind }: { label: string; kind: keyof typeof PLACEHOLDER }) {
  const p = PLACEHOLDER[kind];
  const Icon = p.icon;
  return (
    <div className="flex flex-col gap-1" aria-disabled>
      <span className="text-xs font-semibold text-neutral-500">{label}</span>
      <div className="flex items-center gap-2 rounded border border-dashed border-neutral-200 bg-neutral-100 px-3 py-2 text-neutral-500">
        <Icon size={14} className="shrink-0" />
        <span className="truncate text-xs">{p.text}</span>
      </div>
    </div>
  );
}

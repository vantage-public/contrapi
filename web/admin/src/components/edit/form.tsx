import type { CSSProperties, ReactNode } from "react";
import type { ContentType } from "../../contentTypes";
import { BlocksEditor } from "./BlocksEditor";
import { BooleanToggle, EnumSelect, FieldPlaceholder, JsonEditor, NumberField, TextAreaField, TextField, type FieldRule } from "./fields";
import { UidInput } from "./UidInput";
import { MediaField } from "../media/field";

export type UidExtra = {
  loadedValue: string | null;
  regenerate: () => Promise<string | undefined>;
  check: (value: string) => Promise<boolean | undefined>;
  linked?: boolean;
  onUserEdit?: () => void;
};

/** The input for one editable field, by its kind. */
export function FieldFor({
  rule, value, onChange, error, notice, uid, disabled,
}: {
  rule: FieldRule;
  value: unknown;
  onChange: (v: unknown) => void;
  error?: string | null;
  notice?: ReactNode;
  uid?: UidExtra;
  disabled?: boolean;
}) {
  const str = value === null || value === undefined ? null : String(value);
  switch (rule.kind) {
    case "text":
      return <TextAreaField rule={rule} value={str} onChange={onChange} error={error} disabled={disabled} />;
    case "int":
      return <NumberField rule={rule} value={value} onChange={onChange} error={error} disabled={disabled} />;
    case "bool":
      return <BooleanToggle rule={rule} value={typeof value === "boolean" ? value : null} onChange={onChange} error={error} disabled={disabled} />;
    case "enum":
      return <EnumSelect rule={rule} options={rule.values ?? []} value={str} onChange={onChange} error={error} disabled={disabled} />;
    case "json":
      return <JsonEditor rule={rule} value={str} onChange={onChange} error={error} disabled={disabled} />;
    case "blocks":
      return <BlocksEditor label={rule.label} required={rule.required} value={str} onChange={onChange} error={error} readOnly={disabled} />;
    case "media":
      return <MediaField rule={rule} value={value} onChange={onChange} error={error} disabled={disabled} />;
    case "uid":
      return uid ? (
        <UidInput rule={rule} value={str} onChange={onChange} error={error} notice={notice} disabled={disabled} {...uid} />
      ) : (
        <TextField rule={rule} value={str} onChange={onChange} error={error} notice={notice} disabled={disabled} />
      );
    default:
      return <TextField rule={rule} value={str} onChange={onChange} error={error} notice={notice} disabled={disabled} />;
  }
}

/**
 * The type's edit layout (`contentTypes.ts` `edit`): each row a 12-column grid; a field takes
 * its twelfths once the form is wide enough, the full width below that. Fields of later
 * chunks are placeholders in their place.
 */
export function FormGrid({ t, rules, render }: { t: ContentType; rules: FieldRule[]; render: (rule: FieldRule) => ReactNode }) {
  return (
    <div className="@container flex flex-col gap-5">
      {t.edit.map((row, i) => (
        <div key={i} className="grid grid-cols-12 gap-4">
          {row.map((cell) => {
            const style = { "--span": `span ${cell.size} / span ${cell.size}` } as CSSProperties;
            const rule = rules.find((r) => r.name === cell.name);
            return (
              <div key={cell.name} style={style} className="col-span-12 min-w-0 @lg:[grid-column:var(--span)]">
                {/* Component fields (chunk 04) and dynamic zones (05) render once the server describes them. */}
                {"placeholder" in cell && !((cell.placeholder === "component" || cell.placeholder === "dynamic_zone" || cell.placeholder === "media") && rule)
                  ? <FieldPlaceholder label={cell.label} kind={cell.placeholder} />
                  : rule ? render(rule) : null}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** A refusal's words for the person: the hook's own text, without what the transport adds. */
export function refusalText(message: string): string {
  return message
    .replace(/^(write failed|Runtime error):\s*/i, "")
    .replace(/\s*\((hook_refused|refused by)[^)]*\)\s*$/i, "")
    .replace(/\s*@ 'lib:[^']*'\s*$/, "")
    .trim();
}

/** Which field a refusal is about: the server's field errors, else the field whose label it starts with. */
export function fieldErrorsOf(error: { message: string; fieldErrors?: Record<string, string> }, rules: FieldRule[] | null) {
  const out: Record<string, string> = { ...(error.fieldErrors ?? {}) };
  if (Object.keys(out).length === 0 && rules) {
    const text = refusalText(error.message);
    const rule = [...rules].sort((a, b) => b.label.length - a.label.length).find((r) => text.startsWith(r.label));
    if (rule) out[rule.name] = text;
  }
  return out;
}

export const VALIDATION_TOAST = "There are validation errors in your document. Please fix them before saving.";

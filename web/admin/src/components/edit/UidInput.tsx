import { Field } from "@ark-ui/react/field";
import { CircleAlert, CircleCheck, Link, LoaderCircle, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Tip } from "../ui";
import { FieldShell, type FieldRule } from "./fields";

const WELL_FORMED = /^[A-Za-z0-9\-_.~]*$/;

/**
 * A slug field (agents/chunks/02-edit-view/notes/uid-slug.md): the text, a Regenerate button
 * at its end, and an availability check 300 ms after typing (Available for 4 s, Unavailable
 * until fixed). `linked`: on a new entry the slug follows the title; shown under the field.
 * `regenerate` and `check` call generate_uid / check_uid (the gallery passes stand-ins).
 */
export function UidInput({
  rule, value, onChange, loadedValue, regenerate, check, error, linked, notice, disabled, onUserEdit,
}: {
  rule: FieldRule;
  value: string | null;
  onChange: (v: string | null) => void;
  /** The value the form loaded; it isn't checked again (it is the entry's own). */
  loadedValue: string | null;
  regenerate: () => Promise<string | undefined>;
  check: (value: string) => Promise<boolean | undefined>;
  error?: string | null;
  linked?: boolean;
  notice?: ReactNode;
  disabled?: boolean;
  /** The user typed in the field or pressed Regenerate (breaks the link to the title). */
  onUserEdit?: () => void;
}) {
  const [availability, setAvailability] = useState<"checking" | "available" | "unavailable" | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const v = value ?? "";
    if (v === "" || v === (loadedValue ?? "") || !WELL_FORMED.test(v)) {
      setAvailability(null);
      return;
    }
    const mine = ++seq.current;
    const h = setTimeout(async () => {
      setAvailability("checking");
      const ok = await check(v);
      if (mine !== seq.current) return;
      setAvailability(ok === undefined ? null : ok ? "available" : "unavailable");
    }, 300);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, loadedValue]);

  // "Available" fades after 4 s; "Unavailable" stays.
  useEffect(() => {
    if (availability !== "available") return;
    const h = setTimeout(() => setAvailability(null), 4000);
    return () => clearTimeout(h);
  }, [availability]);

  const malformed = value && !WELL_FORMED.test(value) ? `${rule.label} can only contain letters, digits and - _ . ~` : null;

  async function onRegenerate() {
    onUserEdit?.();
    setRegenerating(true);
    const v = await regenerate();
    setRegenerating(false);
    if (v !== undefined) onChange(v);
  }

  return (
    <FieldShell
      label={rule.label}
      required={rule.required}
      hint={rule.hint}
      error={error ?? malformed}
      notice={
        <>
          {linked && !error && (
            <span className="flex items-center gap-1 text-neutral-600"><Link size={12} /> Follows the title until you edit it</span>
          )}
          {notice}
        </>
      }
    >
      <div className="relative">
        <Field.Input
          value={value ?? ""}
          disabled={disabled}
          onChange={(e) => { onUserEdit?.(); onChange(e.target.value === "" ? null : e.target.value); }}
          className={`w-full rounded border bg-neutral-0 py-2 pl-3 ${availability ? "pr-36" : "pr-10"} text-neutral-800 outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary-200 disabled:bg-neutral-100 ${
            error || malformed ? "border-red-600" : "border-neutral-200"
          }`}
        />
        <div className="absolute inset-y-px right-px flex items-center gap-2 rounded-r bg-neutral-0 pr-1.5 pl-2">
          {availability === "checking" && <LoaderCircle size={14} className="animate-spin text-neutral-500" aria-label="Checking" />}
          {availability === "available" && (
            <span className="flex items-center gap-1 text-xs font-semibold text-[#2f6846]"><CircleCheck size={14} /> Available</span>
          )}
          {availability === "unavailable" && (
            <span className="flex items-center gap-1 text-xs font-semibold text-red-600"><CircleAlert size={14} /> Unavailable</span>
          )}
          <Tip label="Regenerate">
            <button
              type="button"
              aria-label="Regenerate"
              disabled={disabled || regenerating}
              onClick={onRegenerate}
              className="rounded p-1 text-neutral-600 hover:bg-neutral-150 disabled:opacity-40"
            >
              <RefreshCw size={14} className={regenerating ? "animate-spin" : ""} />
            </button>
          </Tip>
        </div>
      </div>
    </FieldShell>
  );
}

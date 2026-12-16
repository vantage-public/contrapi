import type { ReactNode } from "react";
import { observer } from "@vantage-ui/client/react";
import type { ContentType } from "../contentTypes";
import type { ContentRow } from "../db";
import { formatValue, fullDate, relativeDate } from "../format";
import { LocaleChips, StatusBadge } from "./ui";

/** The scalar fields of one entry, read-only, plus its status, locales and dates. */
export const EntryFields = observer(({ t, row }: { t: ContentType; row: ContentRow }) => (
  <dl className="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-3">
    {t.fields.map((f) => (
      <Field key={f.name} label={f.label}>
        <span className="whitespace-pre-wrap">{formatValue(row[f.name], f.format)}</span>
      </Field>
    ))}
    {t.draftAndPublish && (
      <Field label="Status"><StatusBadge status={row.status} /></Field>
    )}
    {t.localized && (
      <Field label="Available in"><LocaleChips locales={row.locales} /></Field>
    )}
    <Field label="Created"><span title={fullDate(row.created_at as string)}>{relativeDate(row.created_at as string)}</span></Field>
    <Field label="Updated"><span title={fullDate(row.updated_at as string)}>{relativeDate(row.updated_at as string)}</span></Field>
  </dl>
));

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-xs font-semibold text-neutral-600">{label}</dt>
      <dd className="min-w-0 break-words text-neutral-800">{children}</dd>
    </>
  );
}

import { observer, useWindow } from "@vantage-ui/client/react";
import { Navigate, useParams, useSearchParams } from "react-router";
import { findType, localeName, type ContentType } from "../contentTypes";
import { entityOf, useDb, type ContentRow } from "../db";
import { EntryFields } from "../components/EntryFields";
import { LocalePicker, StatusBadge } from "../components/ui";

/** A single type opens its one document in the chosen locale (read-only until chunk 02). */
export function SingleTypeView() {
  const { type } = useParams();
  const t = findType(type);
  if (!t) return <Navigate to="/content-manager" replace />;
  if (t.kind === "collection") return <Navigate to={`/content-manager/collection-types/${t.key}`} replace />;
  return <SingleScreen key={t.key} t={t} />;
}

const SingleScreen = observer(({ t }: { t: ContentType }) => {
  const db = useDb();
  const [params, setParams] = useSearchParams();
  const locale = params.get("locale") ?? "en";
  const where: Record<string, unknown> = { is_list_row: true };
  if (t.localized) where.locale = locale;
  const win = useWindow<ContentRow>(entityOf(db, t.entity).where(where), 0, 1);
  const row = win.items[0];

  return (
    <div className="px-10 py-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[2rem] font-semibold leading-tight text-neutral-800">{t.displayName}</h1>
          {t.draftAndPublish && row && <div className="mt-2"><StatusBadge status={row.status} /></div>}
        </div>
        {t.localized && (
          <LocalePicker
            value={locale}
            onChange={(v) => {
              const next = new URLSearchParams(params);
              next.set("locale", v);
              setParams(next);
            }}
          />
        )}
      </div>
      <div className="mt-6 rounded-md bg-neutral-0 p-6 shadow-sm">
        {win.error && <p role="alert" className="text-red-700">{win.error}</p>}
        {!win.settled && !row && <div className="h-3 w-1/3 animate-pulse rounded bg-neutral-150" />}
        {win.settled && !row && !win.error && (
          <p className="text-neutral-600">No {t.displayName} in {localeName(locale)} yet.</p>
        )}
        {row && <EntryFields t={t} row={row} />}
      </div>
    </div>
  );
});

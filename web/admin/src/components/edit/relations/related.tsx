import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { ContentRow } from "../../../db";

/*
 * Opening a related entry (relation-field.md "RelatedEntryDialog", Q4): a relation item's title
 * asks the nearest edit form to open the target's form in the "Edit a relation" dialog. The
 * dialog itself lives with the edit view (pages/EditView.tsx), which owns the form it reuses.
 * The picker's "Create a relation" (Q5) asks the same form for the target's create form in a
 * "Create a relation" dialog; the new entry comes back as if it had been picked.
 */

/** The entry to open: its content type key, document id and the locale to open it in. */
export type RelatedTarget = { type: string; documentId: string; locale: string | null; readOnly?: boolean };

/** A new entry, as the picker hands a picked one to its field. */
export type CreatedEntry = { id: string; documentId: string; title: string; status: unknown; model: ContentRow };

/**
 * An entry to create: its content type key and API entity, the locale (null for a type without
 * locales), the title column and what to put in it (the picker's search text).
 */
export type CreateRequest = {
  type: string; entity: string; locale: string | null; titleColumn: string; title: string;
  onCreated: (e: CreatedEntry) => void;
};

type Opener = { open: (t: RelatedTarget) => void; create?: (r: CreateRequest) => void };

export const RelatedEntryContext = createContext<Opener | null>(null);

/** Opens a related entry's dialog, or null outside an edit form (the gallery). */
export const useOpenRelated = () => useContext(RelatedEntryContext);

/** Everything opened from inside is read-only (the Published tab's relations), and nothing is created. */
export function ReadOnlyRelated({ children }: { children: ReactNode }) {
  const outer = useContext(RelatedEntryContext);
  const value = useMemo<Opener | null>(() => (outer ? { open: (t) => outer.open({ ...t, readOnly: true }) } : null), [outer]);
  return <RelatedEntryContext.Provider value={value}>{children}</RelatedEntryContext.Provider>;
}

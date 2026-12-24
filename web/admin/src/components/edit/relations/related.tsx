import { createContext, useContext, useMemo, type ReactNode } from "react";

/*
 * Opening a related entry (relation-field.md "RelatedEntryDialog", Q4): a relation item's title
 * asks the nearest edit form to open the target's form in the "Edit a relation" dialog. The
 * dialog itself lives with the edit view (pages/EditView.tsx), which owns the form it reuses.
 */

/** The entry to open: its content type key, document id and the locale to open it in. */
export type RelatedTarget = { type: string; documentId: string; locale: string | null; readOnly?: boolean };

type Opener = { open: (t: RelatedTarget) => void };

export const RelatedEntryContext = createContext<Opener | null>(null);

/** Opens a related entry's dialog, or null outside an edit form (the gallery). */
export const useOpenRelated = () => useContext(RelatedEntryContext);

/** Everything opened from inside is read-only (the Published tab's relations). */
export function ReadOnlyRelated({ children }: { children: ReactNode }) {
  const outer = useContext(RelatedEntryContext);
  const value = useMemo<Opener | null>(() => (outer ? { open: (t) => outer.open({ ...t, readOnly: true }) } : null), [outer]);
  return <RelatedEntryContext.Provider value={value}>{children}</RelatedEntryContext.Provider>;
}

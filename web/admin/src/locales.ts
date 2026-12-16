import { useCollection } from "@vantage-ui/client/react";
import { useDb } from "./db";

/*
 * The configured locales (chunk 07): the API's `locales` entity, loaded whole at connect
 * (`load: instant`) and kept live, so a locale added or renamed on the desktop shows in every
 * picker at once. Read it inside `observer` components. Spec:
 * agents/chunks/07-translations/notes/locales.md, "What reads the locales".
 */

export type Locale = { code: string; name: string; isDefault: boolean };

export type Locales = {
  /** The default first, then in the order they were added. */
  locales: Locale[];
  defaultCode: string;
  /** "French (fr)", or the code when it isn't configured. */
  name: (code: string | null | undefined) => string;
  has: (code: string | null | undefined) => boolean;
  /** False until the locales have arrived (decisions such as a redirect wait for it). */
  loaded?: boolean;
};

export function useLocales(): Locales {
  const db = useDb();
  // The entity's whole collection (`.all`), the one the client opens at connect for an instant
  // entity, in the API's default order (created_at): no second read. `loaded` tells "not here
  // yet" from "not configured".
  const { items, loadState } = useCollection(db.locales.all);
  const all: Locale[] = items.map((l) => ({
    code: String(l.code ?? l.id),
    name: String(l.name ?? l.code ?? l.id),
    isDefault: l.is_default === true,
  }));
  return { ...localesFrom(all), loaded: loadState === "complete" || all.length > 0 };
}

/** The same shape from a plain list (tests, the gallery). */
export function localesFrom(all: Locale[]): Locales {
  const defaultCode = all.find((l) => l.isDefault)?.code ?? all[0]?.code ?? "en";
  const locales = [...all.filter((l) => l.code === defaultCode), ...all.filter((l) => l.code !== defaultCode)];
  return {
    locales,
    defaultCode,
    name: (code) => (code ? all.find((l) => l.code === code)?.name ?? code : ""),
    has: (code) => Boolean(code) && all.some((l) => l.code === code),
  };
}

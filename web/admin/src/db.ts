import { useVantage } from "@vantage-ui/client/react";
import type { Schema } from "./vantage.gen";

export const useDb = () => useVantage<Schema>();

/** A content row as the list reads it: the entity's columns by name. */
export type ContentRow = { id: string } & Record<string, unknown>;

/**
 * The Content Manager reads 12 entities through one set of screens, so it addresses
 * them by name. The typed models stay available through useDb() for type-specific code.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function entityOf(db: ReturnType<typeof useDb>, name: string): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (db as any)[name];
}

const TOKEN_KEY = "contrapi.token";
export const getToken = () => localStorage.getItem(TOKEN_KEY) ?? undefined;
export const setToken = (t: string | null) => {
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
  // Chunk 09: the role kept here before is gone; roles come from the server (person.tsx).
  localStorage.removeItem("contrapi.role");
};

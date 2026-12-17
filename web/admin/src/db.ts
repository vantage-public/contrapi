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
const ROLE_KEY = "contrapi.role";
export const getToken = () => localStorage.getItem(TOKEN_KEY) ?? undefined;
export const setToken = (t: string | null) => {
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(ROLE_KEY); }
};

/**
 * The signed-in person's role, as sign_in returned it. Only shapes the screens (Publish
 * disabled for authors); the actions check the session's role themselves.
 */
export const setRole = (role: string | null) =>
  role ? localStorage.setItem(ROLE_KEY, role) : localStorage.removeItem(ROLE_KEY);
export const getRole = () => localStorage.getItem(ROLE_KEY);

/** Publish and unpublish: Super Admin and Editor (Strapi's Author has no publish). An unknown
 * role (signed in before roles were kept) shows the buttons; the server decides. */
export const mayPublish = () => {
  const r = getRole();
  return r === null || r === "super_admin" || r === "editor";
};

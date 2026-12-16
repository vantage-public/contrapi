import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useConnection } from "@vantage-ui/client/react";
import { useDb } from "./db";

/*
 * Who is signed in (chunk 09): id, name, roles and languages, from the server's `me` action
 * (the session's own lists). They shape navigation only: which Home sections and menu entries
 * exist, and the line under the greeting. What a person may do with a record comes from the
 * server per record (useRecordActions); every action and write is checked there again.
 * Spec: agents/chunks/09-editorial-roles/notes/hiding-actions-and-403.md ("The web"),
 * worklists.md.
 */

export type Role = "super_admin" | "editor" | "author" | "reviewer" | "translator";

export type Person = {
  id: string | null;
  name: string;
  roles: string[];
  locales: string[];
};

const ROLE_ORDER: Role[] = ["super_admin", "editor", "author", "reviewer", "translator"];
const ROLE_NAMES: Record<Role, string> = {
  super_admin: "Super Admin",
  editor: "Editor",
  author: "Author",
  reviewer: "Reviewer",
  translator: "Translator",
};

const PersonContext = createContext<{ person: Person | null; error: string | null }>({ person: null, error: null });

/** Asks the server who is signed in, once per connection (a new sign-in is a new connection). */
export function PersonProvider({ children }: { children: ReactNode }) {
  const db = useDb();
  const { principal, status } = useConnection();
  const [state, setState] = useState<{ person: Person | null; error: string | null }>({ person: null, error: null });
  useEffect(() => {
    if (status !== "open" || !principal || principal === "anonymous") return;
    let live = true;
    setState({ person: null, error: null });
    void db.run.me.start({}).done.then((outcome) => {
      if (!live) return;
      if (!outcome.ok) {
        setState({ person: null, error: outcome.error?.message ?? "Couldn't read who you are" });
        return;
      }
      const v = outcome.value as { id?: string | null; name?: string | null; roles?: string[]; locales?: string[] };
      setState({
        person: { id: v.id ?? null, name: v.name ?? String(principal), roles: v.roles ?? [], locales: v.locales ?? [] },
        error: null,
      });
    });
    return () => { live = false; };
  }, [db, principal, status]);
  return <PersonContext.Provider value={state}>{children}</PersonContext.Provider>;
}

/** The signed-in person, or null while it loads. */
export const usePerson = () => useContext(PersonContext).person;
export const usePersonError = () => useContext(PersonContext).error;

// ---------------------------------------------------------------- navigation from the roles
// The same union as lib/content.rhai (roles-and-rights.md, "The roles"), used only to decide
// what to show; the server decides every right.

export const has = (p: Person | null, role: Role) => Boolean(p?.roles.includes(role));

/** Roles the rules know; a person with none of them reads nothing (the "no role yet" state). */
export const hasKnownRole = (p: Person | null) => ROLE_ORDER.some((r) => has(p, r));

/** Reads every entry (all but a person whose only reading role is author). */
export const readsAll = (p: Person | null) =>
  has(p, "super_admin") || has(p, "editor") || has(p, "reviewer") || has(p, "translator");

export const mayCreate = (p: Person | null) => has(p, "super_admin") || has(p, "editor") || has(p, "author");

/**
 * The languages this person may publish in: `null` for every language, else the codes (empty:
 * none). Super Admin, Editor and Reviewer publish everywhere unless the person has languages;
 * a Translator in theirs.
 */
export function publishLocales(p: Person | null): string[] | null {
  if (!p) return [];
  if (has(p, "super_admin")) return null;
  if (has(p, "editor") || has(p, "reviewer")) return p.locales.length === 0 ? null : p.locales;
  if (has(p, "translator")) return p.locales;
  return [];
}

/** May publish in some language: the To publish queue and Home's "Waiting to be published". */
export const mayPublish = (p: Person | null) => {
  const l = publishLocales(p);
  return l === null || l.length > 0;
};

/** May publish in this language (null: a type without languages). */
export function mayPublishIn(p: Person | null, locale: string | null) {
  const l = publishLocales(p);
  if (l === null) return true;
  if (locale === null) return has(p, "editor") || has(p, "reviewer");
  return l.includes(locale);
}

/** The languages a translator works in (Home's "Translations to do", the worklist's tabs). */
export const translatorLocales = (p: Person | null) => (has(p, "translator") ? p!.locales : []);

/** Translations: the worklist for people who translate (editors and super admins too). */
export const mayTranslate = (p: Person | null) =>
  has(p, "super_admin") || has(p, "editor") || has(p, "author") || has(p, "translator");

/**
 * "Author, Translator (fr)": the person's roles in a fixed order, each language-limited role
 * followed by the person's languages ("Translator (no languages)" for a translator without).
 */
export function roleLine(p: Person | null): string {
  if (!p) return "";
  const known = ROLE_ORDER.filter((r) => has(p, r));
  if (known.length === 0) return "No role yet";
  const langs = p.locales.join(", ");
  return known
    .map((r) => {
      const name = ROLE_NAMES[r];
      if (r === "translator") return langs ? `${name} (${langs})` : `${name} (no languages)`;
      if ((r === "editor" || r === "reviewer") && langs) return `${name} (${langs})`;
      return name;
    })
    .join(", ");
}

/** "Hello Arthur": the first name. */
export const firstName = (p: Person | null) => (p?.name ?? "").split(/\s+/)[0] ?? "";

// ---------------------------------------------------------------- per record, from the server

export type RecordAction =
  | "save_entry" | "publish_entries" | "unpublish_entries" | "discard_draft"
  | "create_translation" | "clone_entry" | "delete_entries";

/**
 * Which actions this person may use on these rows of one type, from the server's
 * `record_actions` (it stands in for the API's `$actions`, whose `when:` can't read the
 * session: FEEDBACK.md). `null` until it answers; a row the server left out offers nothing.
 */
export function useRecordActions(typeKey: string | undefined, ids: string[]): Record<string, RecordAction[]> | null {
  return useActionsQuery(typeKey && ids.length ? { type: typeKey, ids } : null, typeKey ? `${typeKey}|${ids.join(",")}` : "");
}

/** The same for rows of several types (the To publish queue), keyed by "type:id". */
export function useEntryActions(entries: string[]): Record<string, RecordAction[]> | null {
  return useActionsQuery(entries.length ? { entries } : null, entries.join(","));
}

function useActionsQuery(args: { type?: string; ids?: string[]; entries?: string[] } | null, key: string) {
  const db = useDb();
  const [state, setState] = useState<{ key: string; actions: Record<string, RecordAction[]> | null }>({ key: "\u0000", actions: null });
  useEffect(() => {
    if (!args) {
      setState({ key, actions: {} });
      return;
    }
    let live = true;
    void db.run.record_actions.start(args).done.then((outcome) => {
      if (!live) return;
      const v = outcome.ok ? (outcome.value as { actions?: Record<string, RecordAction[]> }).actions ?? {} : {};
      setState({ key, actions: v });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, key]);
  return state.key === key ? state.actions : null;
}

/** One record's actions: `null` while loading. */
export function useRecordActionsOf(typeKey: string | undefined, id: string | null | undefined) {
  const map = useRecordActions(typeKey, id ? [id] : []);
  if (!id) return [] as RecordAction[];
  return map === null ? null : map[id] ?? [];
}

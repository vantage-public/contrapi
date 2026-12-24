import { useEffect, useRef, useState, type RefObject } from "react";
import { useBlocker } from "react-router";
import { useDb } from "../../db";
import type { FieldRule } from "./fields";

const rulesCache = new Map<string, FieldRule[]>();

/** The rules already fetched for a content type or component table, or null. */
export const cachedRules = (type: string): FieldRule[] | null => rulesCache.get(type) ?? null;
/** Sets a type's rules without asking the server (the gallery's sample components). */
export const primeRules = (type: string, rules: FieldRule[]) => { rulesCache.set(type, rules); };

/** A type's rules outside React (Save, for a collapsed block's content): cached, else asked once. */
export async function loadRules(db: ReturnType<typeof useDb>, type: string): Promise<FieldRule[] | null> {
  const cached = rulesCache.get(type);
  if (cached) return cached;
  const outcome = await db.run.describe_fields.start({ type }).done;
  if (!outcome.ok) return null;
  const fields = ((outcome.value as { fields?: FieldRule[] } | undefined)?.fields ?? []);
  rulesCache.set(type, fields);
  return fields;
}

/** The type's editable fields and their rules, from the server (`describe_fields`), once per type. */
export function useFieldRules(type: string): { rules: FieldRule[] | null; error: string | null } {
  const db = useDb();
  const [rules, setRules] = useState<FieldRule[] | null>(() => rulesCache.get(type) ?? null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const cached = rulesCache.get(type);
    if (cached) { setRules(cached); return; }
    if (!type) return;
    let live = true;
    void db.run.describe_fields.start({ type }).done.then((outcome) => {
      if (!live) return;
      if (!outcome.ok) { setError(outcome.error.message); return; }
      const fields = ((outcome.value as { fields?: FieldRule[] } | undefined)?.fields ?? []);
      rulesCache.set(type, fields);
      setRules(fields);
    });
    return () => { live = false; };
  }, [db, type]);
  return { rules, error };
}

/**
 * Leaving with unsaved changes asks first (react-router's blocker for in-app navigation, the
 * browser's own prompt for reload and closing the tab). `allowNext()` lets the next
 * navigation through: after a save, or when the user confirmed.
 */
export function useUnsavedGuard(dirty: boolean) {
  const allow = useRef(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (allow.current) { allow.current = false; return false; }
    return dirty && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search);
  });
  useLeaveWarning(dirty);
  return { blocker, allowNext: () => { allow.current = true; } };
}

/** The browser's own prompt on reload or closing the tab while `dirty`. */
export function useLeaveWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
}

const inField = (el: EventTarget | null) => {
  const n = el as HTMLElement | null;
  if (!n) return false;
  return n.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(n.tagName) || Boolean(n.closest?.("[contenteditable=true]"));
};

/**
 * The edit view's keys (keyboard-and-live.md, Q4): ⌘/Ctrl+S and ⌘/Ctrl+Enter save,
 * ⌘/Ctrl+Shift+Enter publish (06), ⌘/Ctrl+Alt+↓/↑ next/previous anywhere, J/K outside fields,
 * `?` the shortcuts sheet.
 *
 * Chunk 03: a form inside the related-entry dialog passes `scope` (its element, marked
 * `data-embedded-editor`) and takes only the keys pressed inside it; the page's form ignores
 * those, so ⌘S in the dialog saves the dialog's entry and nothing else.
 */
export function useEditShortcuts(handlers: {
  save?: () => void; publish?: () => void; next?: () => void; prev?: () => void; help?: () => void;
}, scope?: RefObject<HTMLElement | null>) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const h = ref.current;
      const target = e.target instanceof Element ? e.target : null;
      if (scope) { if (!target || !scope.current?.contains(target)) return; }
      else if (target?.closest("[data-embedded-editor]")) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !e.altKey && !e.shiftKey && (e.key.toLowerCase() === "s" || e.key === "Enter")) {
        e.preventDefault();
        h.save?.();
        return;
      }
      if (mod && e.shiftKey && e.key === "Enter") {
        e.preventDefault();
        // Not while a dialog is open (06 web.md); the handler itself does nothing while Publish is disabled.
        if (!document.querySelector("[role=dialog][data-state=open], [role=alertdialog][data-state=open]")) h.publish?.();
        return;
      }
      if (mod && e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        (e.key === "ArrowDown" ? h.next : h.prev)?.();
        return;
      }
      if (mod || e.altKey || inField(e.target)) return;
      if (document.querySelector("[role=dialog][data-state=open], [role=alertdialog][data-state=open]")) return;
      if (e.key === "j" || e.key === "J") { e.preventDefault(); h.next?.(); }
      else if (e.key === "k" || e.key === "K") { e.preventDefault(); h.prev?.(); }
      else if (e.key === "?") { e.preventDefault(); h.help?.(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

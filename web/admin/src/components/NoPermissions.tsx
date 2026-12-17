import { ShieldOff } from "lucide-react";
import { Link } from "react-router";
import { useDb, setToken } from "../db";

/*
 * The 403 state (chunk 09, Strapi's "No permissions" page), shown in place of a page:
 * - `notFound`: the entry in the URL doesn't reach this person (another person's, or deleted;
 *   one message for both, Q8: it doesn't reveal what exists), with "Back to the list" and "Home";
 * - `noRole`: the person has no role the rules know, with "Sign out".
 * Plain sentences only: never a rule, table name or raw error.
 * Spec: agents/chunks/09-editorial-roles/notes/hiding-actions-and-403.md, mockups/review-queue.html.
 */
export function NoPermissions({ kind, backTo, message }: { kind: "notFound" | "noRole"; backTo?: string; message?: string }) {
  const db = useDb();
  async function signOut() {
    await db.run.sign_out.start({}).done;
    setToken(null);
    await db.reconnect();
  }
  const button = "rounded border border-neutral-200 bg-neutral-0 px-4 py-1.5 font-semibold text-neutral-800 hover:border-neutral-500";
  return (
    <div className="p-10">
      <div role="alert" className="mx-auto flex max-w-2xl flex-col items-center gap-3 rounded-md border border-dashed border-neutral-200 bg-neutral-0 px-8 py-14 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-neutral-100 text-neutral-500">
          <ShieldOff size={26} />
        </div>
        <h2 className="text-base font-semibold text-neutral-800">You don't have the permissions to access that content</h2>
        {kind === "notFound" ? (
          <>
            <p className="text-neutral-600">{message ?? "It may belong to someone else, or it was deleted."}</p>
            <div className="mt-2 flex gap-3">
              {backTo && <Link to={backTo} className={button}>Back to the list</Link>}
              <Link to="/" className={button}>Home</Link>
            </div>
          </>
        ) : (
          <>
            <p className="text-neutral-600">Your account has no role yet. Ask an administrator to give you one.</p>
            <button type="button" onClick={() => void signOut()} className={`${button} mt-2`}>Sign out</button>
          </>
        )}
      </div>
    </div>
  );
}

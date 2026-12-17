import { useState, type FormEvent } from "react";
import { FileText } from "lucide-react";
import { useDb, setToken } from "../db";
import { useSettings } from "../settings";

/** The web admin's sign-in: runs the project's `sign_in` action, keeps the token, reconnects.
 *  Where the environment's settings list demo accounts, one button per role fills them in. */
export function SignIn({ notice }: { notice?: string }) {
  const db = useDb();
  const demos = useSettings().demo ?? [];
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      // A refused token halts the connection: come back as anonymous before signing in.
      if (db.connection.get().halted) await db.reconnect();
      const run = db.run.sign_in.start({ email, password });
      const outcome = await run.done;
      if (!outcome.ok) {
        setError(outcome.error?.message ?? "Sign-in failed");
        return;
      }
      const token = (outcome.value as { token?: string } | undefined)?.token;
      if (!token) {
        setError("Sign-in failed");
        return;
      }
      setToken(token);
      // The roles and languages come back from the server's `me` once connected (person.tsx).
      const conn = await db.reconnect();
      if (conn.halted) setError(conn.error ?? "Sign-in refused");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-neutral-100 p-6">
      <form onSubmit={submit} className="w-full max-w-sm rounded-md bg-neutral-0 p-8 shadow-sm">
        <div className="mb-6 flex flex-col items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary-600 text-white">
            <FileText size={20} />
          </div>
          <h1 className="text-xl font-semibold text-neutral-800">Welcome to Contrapi</h1>
          <p className="text-neutral-600">Log in to your account</p>
        </div>
        {notice && <p className="mb-4 rounded bg-neutral-100 px-3 py-2 text-neutral-600">{notice}</p>}
        <label className="mb-1 block text-xs font-semibold text-neutral-800" htmlFor="email">Email</label>
        <input
          id="email" type="email" autoComplete="username" required value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mb-4 w-full rounded border border-neutral-200 px-3 py-2 outline-none focus:border-primary-600"
        />
        <label className="mb-1 block text-xs font-semibold text-neutral-800" htmlFor="password">Password</label>
        <input
          id="password" type="password" autoComplete="current-password" required value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mb-4 w-full rounded border border-neutral-200 px-3 py-2 outline-none focus:border-primary-600"
        />
        {error && <p role="alert" className="mb-4 text-sm text-red-600">{error}</p>}
        <button
          type="submit" disabled={pending}
          className="w-full rounded bg-primary-600 px-4 py-2 font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
        >
          {pending ? "Signing in…" : "Login"}
        </button>
        {demos.length > 0 && (
          <div className="mt-6 border-t border-neutral-200 pt-4">
            <p className="mb-2 text-xs text-neutral-600">Demo accounts: fill in one role</p>
            <div className="grid grid-cols-2 gap-2">
              {demos.map((d) => (
                <button
                  key={d.email} type="button"
                  onClick={() => {
                    setEmail(d.email);
                    setPassword(d.password);
                    setError(null);
                  }}
                  className="rounded border border-neutral-200 px-3 py-1.5 text-sm text-neutral-800 hover:border-primary-500"
                >
                  {d.role}
                </button>
              ))}
            </div>
          </div>
        )}
      </form>
    </div>
  );
}

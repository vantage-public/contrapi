import type { ReactNode } from "react";
import { useConnection } from "@vantage-ui/client/react";
import { setToken } from "./db";
import { SignIn } from "./pages/SignIn";

/**
 * Connecting, refused, out of date, or signed out (anonymous): what to show before the app.
 * Under `auth: none` (local development) the principal is `dev` and no sign-in is asked.
 */
export function ConnectionGate({ children }: { children?: ReactNode }) {
  const { status, error, principal } = useConnection();
  if (status === "protocol_mismatch")
    return <p role="alert" className="p-6">This page is out of date. Reload it. ({error})</p>;
  if (status === "refused") {
    // A stored token the server no longer accepts: forget it and offer the sign-in again.
    setToken(null);
    return <SignIn notice={error === "signed out" ? "You were signed out." : `Signed out: ${error}`} />;
  }
  if (principal === "anonymous") return <SignIn />;
  // Until the server names who we are, open nothing (a signed-out read is refused).
  if (!children || !principal) return <p className="p-6 text-neutral-600">Connecting…</p>;
  return children;
}

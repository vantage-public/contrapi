import { Tooltip } from "@ark-ui/react/tooltip";
import { Portal } from "@ark-ui/react/portal";
import { FileText, House, Image, LogOut, PackageCheck, PenLine, Search, type LucideIcon } from "lucide-react";
import { mayPublish, usePerson } from "../person";
import { releasesPath } from "../releases";
import type { ReactNode } from "react";
import { NavLink, Outlet } from "react-router";
import { useConnection } from "@vantage-ui/client/react";
import { useDb, setToken } from "../db";
import { CommandPalette, openPalette } from "./CommandPalette";
import { Toaster } from "./Toaster";
import { UploadTray } from "./media/uploads";
import { uploads } from "../media";

type RailItem = { to: string; label: string; icon: LucideIcon; disabled?: boolean; end?: boolean };

const RAIL: RailItem[] = [
  // Home first, Strapi's place (chunk 09: each person's worklists).
  { to: "/", label: "Home", icon: House, end: true },
  { to: "/content-manager", label: "Content Manager", icon: PenLine },
  { to: "/media", label: "Media Library", icon: Image },
];

const base = "flex h-9 w-9 items-center justify-center rounded-md transition-colors";

/** The left icon rail (Strapi's main nav) and the page area beside it. */
export function AppShell() {
  const db = useDb();
  const { principal } = useConnection();
  const person = usePerson();
  // Chunk 08: the upload store talks to this connection.
  uploads.bind(db);
  const signedIn = principal !== null && principal !== "dev" && principal !== "anonymous";

  async function signOut() {
    await db.run.sign_out.start({}).done;
    setToken(null);
    await db.reconnect();
  }

  return (
    <div className="flex h-full">
      <nav className="flex w-14 flex-col items-center gap-2 border-r border-neutral-150 bg-neutral-0 py-3">
        <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-md bg-primary-600 text-white">
          <FileText size={18} />
        </div>
        {RAIL.map((item) => (
          <RailLink key={item.to} item={item} />
        ))}
        {/* Chunk 14: Releases, for people who may publish in some language (authors see their
            entries' releases in the edit view only, Q1). */}
        {mayPublish(person) && <RailLink item={{ to: releasesPath, label: "Releases", icon: PackageCheck }} />}
        <Tip label="Search (⌘K)">
          <button type="button" aria-label="Search (⌘K)" onClick={openPalette} className={`${base} text-neutral-500 hover:bg-neutral-100`}>
            <Search size={18} />
          </button>
        </Tip>
        <div className="flex-1" />
        {signedIn && (
          <Tip label={`Sign out ${principal}`}>
            <button type="button" aria-label="Sign out" onClick={signOut} className={`${base} text-neutral-500 hover:bg-neutral-100`}>
              <LogOut size={18} />
            </button>
          </Tip>
        )}
      </nav>
      <div className="flex min-w-0 flex-1">
        <Outlet />
      </div>
      <CommandPalette />
      <Toaster />
      <UploadTray />
    </div>
  );
}

function Tip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip.Root positioning={{ placement: "right" }} openDelay={200} closeDelay={0}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Portal>
        <Tooltip.Positioner>
          <Tooltip.Content className="rounded bg-neutral-900 px-2 py-1 text-xs text-white">{label}</Tooltip.Content>
        </Tooltip.Positioner>
      </Portal>
    </Tooltip.Root>
  );
}

function RailLink({ item }: { item: RailItem }) {
  const Icon = item.icon;
  return (
    <Tip label={item.label}>
      {item.disabled ? (
        <span aria-label={item.label} className={`${base} cursor-not-allowed text-neutral-200`}>
          <Icon size={18} />
        </span>
      ) : (
        <NavLink
          to={item.to}
          end={item.end}
          aria-label={item.label}
          className={({ isActive }) =>
            `${base} ${isActive ? "bg-primary-100 text-primary-600" : "text-neutral-500 hover:bg-neutral-100"}`
          }
        >
          <Icon size={18} />
        </NavLink>
      )}
    </Tip>
  );
}

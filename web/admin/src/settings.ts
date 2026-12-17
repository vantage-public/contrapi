// Per-environment settings, read at start from /config/settings.json. No file means the
// defaults: no demo buttons. Locally the file is web/admin/public/config/settings.json, which
// git ignores; the hosted demo's image carries deploy/hosted-demo/settings.json
// (docs/demo-accounts.md).
import { useEffect, useState } from "react";

export interface DemoAccount {
  role: string;
  email: string;
  password: string;
}
export interface Settings {
  demo?: DemoAccount[];
}

let loaded: Promise<Settings> | null = null;

export function loadSettings(): Promise<Settings> {
  loaded ??= (async () => {
    try {
      const res = await fetch("/config/settings.json", { cache: "no-store" });
      // With no file, the server answers with index.html (status 200): check the type.
      if (!res.ok || !res.headers.get("content-type")?.includes("application/json")) return {};
      return (await res.json()) as Settings;
    } catch {
      return {};
    }
  })();
  return loaded;
}

export function useSettings(): Settings {
  const [settings, setSettings] = useState<Settings>({});
  useEffect(() => {
    let live = true;
    void loadSettings().then((s) => live && setSettings(s));
    return () => {
      live = false;
    };
  }, []);
  return settings;
}

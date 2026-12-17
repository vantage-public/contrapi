# Demo accounts

Development and demos only. `tests/seed.sql` is the dev seed and the only place these accounts
get a password. **Production must never load `tests/seed.sql`**: a production database gets its
people from the desktop (Settings → Admin users), with their own passwords.

Every account's password is `contrapi-demo-2026`.

| role | email |
|---|---|
| Super admin | admin@contrapi.local |
| Editor | editor@contrapi.local |
| Author | author@contrapi.local |
| Reviewer | reviewer@contrapi.local |
| Translator (French only) | translator-fr@contrapi.local |
| Author and translator (French only) | writer-fr@contrapi.local |

## Demo buttons on the web sign-in

The sign-in page shows one button per account only when the environment's settings list demo
accounts. The web admin reads `/config/settings.json` at start (no file: no buttons).

- Locally the file is `web/admin/public/config/settings.json`. Git ignores it; copy
  `deploy/hosted-demo/settings.json` there on a demo machine.
- The hosted demo has the buttons: the `Dockerfile` copies `deploy/hosted-demo/settings.json`
  to `/app/web/config/settings.json`.
- An installation of your own leaves that `Dockerfile` line out, or mounts its own
  `settings.json` at `/app/web/config/` with no `demo` key.

## Give an existing database the demo password

Loading the seed resets every row. To set only the passwords on a database that already has the
seeded people, run the `UPDATE` from `tests/demo_passwords.sql`.

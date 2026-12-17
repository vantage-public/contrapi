# contrapi

A headless CMS built with [Vantage](https://github.com/romaninsh/vantage): content types, a
Content Manager, a Media Library, translations and draft & publish, in the spirit of Strapi.
Its demo content is Strapi's LaunchPad site.

- **Desktop app (Vantage):** for administrators. Content types are native tables
  (`table/*.yaml`); roles and admin users are YAML and plain admin pages.
- **Web admin (`web/admin/`):** for content creators, reviewers and translators. React with
  Ark UI, connected to Vantage's WebSocket API (`api/admin.yaml`), with live updates.

contrapi contains none of Strapi's code. It was written from scratch after studying how Strapi
behaves. "Strapi" is a trademark of Strapi Solutions SAS. contrapi has no connection to Strapi
and is not endorsed by it.

## Run it

1. Open this folder in Vantage. It starts the local Postgres from `composer.yaml` and asks for
   the `local` profile's `SECRET_POSTGRES_URL` (see `.env.example`).
2. Build the database: `./ingress.sh <compose project> seed` loads `tests/schema.sql` and
   `tests/seed.sql` (generated from `agents/chunks/*/seed/*.json` by `tests/make_seed.py`).
   The schema includes change-notification triggers, so open lists update live.
3. The seeded people sign in with a shared demo password (`docs/demo-accounts.md`). To give
   someone their own, open Settings → Admin users in the desktop app, right-click the person,
   choose **Set password**.
4. Vantage builds `web/admin/` in its web dev container and serves it at the `admin` API's
   address; sign in there. Copy `deploy/hosted-demo/settings.json` to
   `web/admin/public/config/` for one sign-in button per demo account.

## How it is built

The rebuild is tracked in `agents/`: `agents/README.md` holds the decisions, `agents/chunks.md`
the parts in order, and each chunk folder its specs and feature list.

## Licence

Apache License 2.0, see `LICENSE`. The demo content has its own origin, see `NOTICE`.

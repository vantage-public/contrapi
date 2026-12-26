# Preview

## What Vantage already does

- Who may read the entry: the editorial rule. `preview_entry` reads it as the caller.
- The settings page: a binder over `preview_settings`.
- The edit form, its Save, Publish and stage check: the edit view's own (`Embedded.preview`).

## What the original does (refs/strapi v5.66, LaunchPad)

- A project's `preview.config.handler` answers one URL per entry, locale and status, or null (no
  panel). LaunchPad's: page `/<slug>` (`homepage` is `/`), product `/products/<slug>`, article
  `/blog/<slug>`, product-page `/products`, blog-page `/blog`, behind `/<locale>`; opened through
  the frontend's `/api/preview?secret&url&status`, which checks the secret, sets its draft mode
  and redirects.
- The preview page frames that URL, sends `strapiUpdate` to it after a save, and on paid plans
  shows the form beside it and edits fields by clicking them on the site.

## Ours

- `preview_entry` (type, document_id, locale, status) answers `state` (ready, off, no_page,
  no_slug), the `path` and the site's address; `web/admin/src/preview.ts` puts them together. The
  path uses the slug of the version previewed: a published slug can differ from its draft's.
- **Refresh.** LaunchPad's four frontends take messages only from the content API's origin
  (`origin !== API_URL`). Our admin is another origin, so the message would be dropped; the page
  mounts a new frame instead. The site starts at its top again.
- Switching Draft / Published keeps unsaved changes; closing the preview over them asks.

## The address

Table `preview_settings`, one row: `https://<site>/api/preview?secret=<the site's PREVIEW_SECRET>`.
Empty (the default) hides the preview.

- Not `secrets.get`: it works on the desktop, but on vantage-server 1.21.5 an action gets
  "secrets: no project is open".
- Not `${profile.…}` in an `application.yaml` variable: when it isn't set, the server stops at
  start, so every deployment would need it.
- No API serves the table. As in Strapi, the finished address, its secret included, reaches the
  browser of whoever opens a preview.

## Deploying

- The table comes from `tests/schema.sql` (`CREATE TABLE IF NOT EXISTS`, with its row); an existing
  database needs that part run once. Without it the panel stays hidden.
- The site must allow being framed by the admin, and must run over https on a real domain: its
  draft-mode cookie is a third-party cookie inside the frame. A browser that blocks those shows the
  published version there; "Open the site in a new tab" works. Locally use 127.0.0.1 for both,
  not localhost for one of them.
- Drafts are read without a token (`app.strapi_public_drafts`, chunk 10 Q1).

## Checked

`tests/scenarios/preview.yaml`, `web/admin/test/preview.test.ts`, one check in
`tests/admin_probe.mjs`; live with LaunchPad's Next site through `experiments/stack.sh`.

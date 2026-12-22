# Writes: POST, PUT, DELETE (API tokens only)

LaunchPad's frontends never write content (their only POSTs are end-user sign-in and sign-up,
`end-user-auth.md`). Writes matter for scripts and integrations holding a full-access or
custom token. Proposed as the chunk's **last round**, scalar fields first (Q3).

## What Vantage already does

- Table hooks run on every write path: `content::normalise` (ids, stamps, document ids),
  `content::validate` (required, lengths, UID rules, locales), the component and zone hooks
  (04/05). A write from the API gets the same refusals as the web. Nothing to build.
- `atomic: true` actions: all or nothing, `fail("…")` rolls back. Nothing to build.
- The publish machinery in `lib/content.rhai`: `publish_draft(h, t, draft, user_id, history)`,
  `unpublish_version(...)`, `delete_tree(h, tree)`, `component_tree(...)`,
  `copy_components(...)`, `new_document_id()`. Reused, not rewritten.
- Not reusable as they are: the actions `create_entry`, `save_entry`, `delete_entries`,
  `publish_entries` read `session.roles` / `session.is_desktop()`, and a session-less run
  throws `no session` on a field read. So the three `strapi_*` write actions call the library
  functions those actions call, not the actions.

## What the original does (`core-api/controller/collection-type.ts`, `single-type.ts`)

- `POST /api/:plural` body `{ "data": { … } }` (no `data` object → 400 `Missing "data" payload
  in the request body`); creates a document in `?locale=` (default locale); with draft &
  publish it creates the draft and, with `?status=published`, publishes it too; answers 201
  with the document (`{ data, meta: {} }`).
- `PUT /api/:plural/:documentId` (`PUT /api/:singular` creates or updates a single type):
  updates the draft of that locale (creating the locale if it doesn't exist); `?status=published`
  also publishes; answers 200 with the document. Attributes absent from `data` are unchanged;
  a component or zone present in `data` is **replaced whole**.
- `DELETE /api/:plural/:documentId?locale=` deletes that locale's versions (`locale=*` all);
  204, no body. Single types the same without the id.
- Input is validated (`validateInput`: unknown keys 400 `Invalid key x`) and sanitised
  (private fields dropped).

## Our design (round 3; names binding)

- `strapi_create`, `strapi_update`, `strapi_delete`: `kind: script`, routes in
  `overview.md`. Each: `strapi::caller` → `allowed(caller, t, "create"|"update"|"delete")` (403
  otherwise) → `strapi::input(t, args.data)` maps Strapi names to columns and refuses unknown
  or non-scalar keys with 400 `Invalid key x` → the write.
- Scalars: `table(t).insert(...)` / `patch(...)` of the draft row (or the only row on a type
  without D&P); hooks fill `document_id`, stamps, and judge. The writes sit in an
  `atomic { … } rollback (e) { … }` block (the action itself is not `atomic: true`): the
  rollback branch returns `respond(400, { data: null, error: { status: 400, name:
  "ValidationError", message: <the hook's words>, details: {} } })`, so the client gets
  Strapi's shape and nothing is half-written (`fail` would roll back too, but answers
  problem+json). First thing to check: that a hook's text reaches `e` whole.
- `?status=published`: `content::publish_draft(...)` after the write, in the same run.
- DELETE: the draft and published rows of that locale (all with `locale=*`) and their trees,
  as `delete_entries` does through `content::delete_tree`.
- Components, zones and relations in `data`: **not in round 3**; a key of that kind is 400
  `Invalid key x` with `details.reason: "not supported by contrapi yet"` (ours) until Q3 is
  answered.
- The rule branch: `datasource/contrapi.yaml` `exceptions:` gain `{ type: action, name:
  strapi_create }`, `strapi_update`, `strapi_delete` (no `when:`: there is no session; the
  action's token check is the boundary). Hooks see `session == ()` and skip owner checks;
  `created_by_id` stays NULL (Strapi records no creator for token writes either).
- Audit: every write is an action run in the `api:strapi` feed with the token's name as
  principal text in the log line (`log_event` with `#{ token: caller.name }`).

## How it is checked

Scenario `scenarios/strapi-writes.yaml` (parked): create a draft and read it back; create with
`status=published` gives two rows; update changes only the given field; a read-only token is
refused; `data` missing is 400; a hook refusal (slug taken) arrives as a 400 ValidationError
with the hook's words; DELETE of one locale leaves the other.

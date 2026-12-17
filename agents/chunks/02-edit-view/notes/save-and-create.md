# Create and save: draft rows, status, document ids, stamps

Revised 2026-12-16 after Q3: saving is a plain Vantage record write of the changed fields
(the client's draft and `$flash()`), not an action. Two people editing different fields both
keep their changes; on the same field the later save wins; the live banner tells each of them.

## What the user sees

- **Create new entry** (list) opens `…/collection-types/:type/create?locale=en`. Heading
  "Create an entry", an empty form, **Save** (and Publish, chunk 06). Save creates the entry and
  the URL becomes `…/:type/:documentId` (replace, not a new history entry). Toast **"Saved
  document"**.
- On an existing entry, Save is disabled until a field changes (and while saving); after Save the
  form is clean again, toast "Saved document". A refused save shows the errors under the fields
  and a toast "There are validation errors in your document. Please fix them before saving."
- The status badge under the heading (Draft / Published / Modified, D&P types) follows the save:
  a Published entry becomes **Modified** after its draft is saved.
- Single types: the menu entry opens the one document in the chosen locale; if it doesn't exist
  in that locale the form is empty and Save creates it.

## What the original's code does

- `content-manager/server/src/controllers/collection-types.ts:createDocument`: permission check,
  `sanitizeCreateInput`, `setCreatorFields({ user })` (sets `createdBy` and `updatedBy` to the
  admin user), then `documentManager.create(model, { data, locale, status })`.
- `core/src/services/document-service/repository.ts:create`: `DP.filterDataPublishedAt`
  (a client can't set `publishedAt`), `DP.setStatusToDraft` + `statusToData`: on D&P types
  `published_at = null` (the draft row); **on types without D&P `published_at = now`** (their only
  row counts as published). Locale defaults to the default locale (`en`). The document id is
  `createDocumentId` = cuid2 (`core/src/utils/transform-content-types-to-models.ts:197`), 24
  lowercase characters, first a letter.
- `updateDocument`: loads the **draft** row of the document in the locale
  (`findOne(..., status: 'draft')`); 404 if the document doesn't exist at all; if the document
  exists but not in this locale, the save **creates** that locale (`repository.update` →
  `entries.create` with `copyNonLocalizedFields`, chunk 07); `setCreatorFields({ isEdition:
  true })` sets only `updatedBy`. `repository.update` always writes the draft row
  (`DP.setStatusToDraft`); on non-D&P types it sets `published_at = now` again on every save.
- The published row is never touched by Save. Status (`document-metadata.ts:getStatus`):
  Modified when the draft's `updated_at` is later than the published row's.
- The admin sends the **whole form** on Save (`DocumentActions.tsx:UpdateAction.handleUpdate`,
  `transformDocumentData(latestValues)`), not just the changed fields.
- Single types (`controllers/single-types.ts:createOrUpdate`): one document per type; the first
  save in any locale creates it, a later locale gets the same document id.

## What the database shows

- `articles`: per document and locale a draft row and (once published) a published row with the
  same `document_id`, `created_at`; after publish both share `updated_at` (e.g. id 2 / id 11:
  `updated_at` 2026-02-20 00:00:05.093, published 00:00:05.108).
- `categories` (no D&P): one row per document and locale, `published_at` a few ms after
  `updated_at`: every save re-stamps it.
- `created_by_id` / `updated_by_id`: NULL in every seed row (imported). `admin_users` is empty
  (reset database), so a before/after with a real save couldn't be made: Q1.

## Anti-patterns

- **Whole-form saves**: every save rewrites every field, so two people editing different fields
  of one entry overwrite each other silently. → The web edits a client draft and `$flash()`
  sends only the dirty fields (Q3, answered).
- **Last save wins without a word.** → Same field: the later save still wins (the user's choice),
  but the live banner tells both people, and flags a field the other person also changed.
- **`updated_at` moves on a save that changed nothing**, turning a Published entry "Modified"
  for nothing. → `updated_at` moves only when a content field changes.
- **A save engine of its own** (controllers, document manager, sanitisers) → Vantage's record
  writes with table hooks; no save action.
- **Non-D&P types rewrite `published_at` on every save.** Kept: the Strapi-shaped API (chunk 10)
  returns `publishedAt`; noted so nobody "fixes" it by accident.

## What Vantage already does

- Web writes: `useServo(model)` gives an edit draft (`$isDirty`, `$dirty(field)`,
  `$revert(field?)`, `$status`, `$errors`); `draft.$flash()` sends only the dirty fields and
  rolls back with the refusal on failure (`vantage-client` SKILL.md "Write",
  `references/react.md` "Drafts in forms"). Nothing to build for partial saves.
- Which columns a client may write: the entity's `writable:` (`vantage-faq/references/
  writable-columns.md`); others are refused `forbidden` before any hook runs.
- Hooks run for every writer (web, desktop, actions, scripts); a hook's `throw` reaches the
  client whole.
- Desktop admin: the binder's Add, Details (Save, Revert) and Delete over every row, through the
  same hooks. Nothing to build.
- Live updates of every saved row to open lists and records (`notify: true` on Postgres).
- Who is signed in: `session.user_id` (`application.yaml` `session.fields`), `()` in a hook for
  Vantage's own writes.

## Our design

### Hooks on the 12 content tables (`hook:` in each `table/<key>.yaml`)

The same short hook on every table, the logic in `lib/content.rhai`:

- `normalise` (insert, update, patch):
  - insert: `document_id` empty → `content::new_document_id()` (one letter `a-z`, then 23 of
    `a-z0-9`, `random_string`); `created_at` empty → `now()`; `created_by_id` from
    `session.user_id` when the session has one.
  - `updated_at` → `now()` when a **content field** (`content::fields(type)`) differs from
    `stored` (or on insert when empty). A write that sets `updated_at` itself to a value other
    than the stored one keeps it (chunk 06's publish copies the draft's `updated_at` this way).
  - `updated_by_id` from `session.user_id` when a content field changed and the session has one.
    Desktop writes (no `user_id`) leave both `*_by_id` as they are.
  - non-D&P types: `published_at` → `now()` when a content field changed (Strapi re-stamps it
    on every save; their only row is always published). On insert, `now()`.
  - `locale`: NULL on non-localized types (`logo`, `redirection`), whatever was sent.
- `validate`:
  - **The published row is not edited.** On a D&P type, an update of a row whose stored
    `published_at` is set must also move `published_at`; otherwise
    `throw "The published version can't be edited; edit the draft and publish it"`. Only
    publishing (chunk 06, which sets a new `published_at`) changes that row; a client can't move
    `published_at` (not in `writable:`), so client writes reach the draft only. Holds for the
    desktop and scripts too.
  - **Identity doesn't change**: an update that changes `document_id` or `locale` is refused
    ("An entry's document and locale can't change"). Translations are new rows (07).
  - Field rules: `content::check(type, record)` (validation.md); on `article`, `page`, `product`
    also the slug-among-drafts read, in the hook body (`lib/` helpers see only their arguments).
- Not hooks: who may create or edit (chunk 09 rules); which columns a client writes (`writable:`).

Implementer checks: hooks guard `session != ()` before reading `session.user_id`; drop
`mandatory` from `document_id` if the desktop Add form then demands it (the hook fills it).

### `lib/content.rhai` additions

- `fields(type)` → map of the type's editable scalar fields, each `#{ kind, label, required,
  max_length, min_length, target, default, hint }` (kinds `string`, `text`, `uid`, `int`,
  `bool`, `blocks`); the values per type are in `validation.md`.
- `has_draft_and_publish(type)`, `is_single(type)`, `locales()` → `["en", "fr"]`,
  `default_locale()` → `"en"` (until the `locale` table of 07).
- `new_document_id()`, `slugify(text)`, `check(type, record)` (throws the first broken rule;
  every message starts with the field's label, `validation.md`).

### Saving (no action)

- Web: `EditView` loads the row the form edits: `db.<entity>.where({ document_id, locale,
  is_list_row: true })` (the draft on D&P types, the only row otherwise), then
  `useServo(model)`. Inputs set draft fields; Save is enabled by `$isDirty`; Save/⌘S calls
  `$flash()`. Refusals: `$errors` per field when the server names one, else the message goes
  under the field whose label it starts with, and the toast as Strapi's.
- The record follows the live row; what the banner does on someone else's save:
  `keyboard-and-live.md`.

### Creating, duplicating, slugs (actions, `kind: script`)

| action | why an action | params | does | returns |
|---|---|---|---|---|
| `create_entry` | a client insert can't make the row: the server mints a text id (`<table>:<16 hex>`) and these tables have integer identity ids (`vantage-api/references/testing.md`, "Record ids"); single types also need the existing document id read first | `type`, `locale` (opt.), `values` | localized: locale defaults to `en`, must be in `locales()`; non-localized: NULL. Collection type: a new document. Single type: reuses the type's document id if any row exists; `fail("This /blog already exists in English; open it instead")` if this locale exists. Inserts one row (the hooks stamp it, check it, and set `published_at` on non-D&P types). `values` keys outside `content::fields(type)` → `fail("Unknown field `<name>`")`. | `{ document_id, id }` |
| `clone_entry` | an insert (same id reason), and the copy reads the source server-side (later also its components, relations and blocks, chunks 03-05) | `type`, `document_id`, `locale`, `values` (the clone form's values) | `notes/duplicate.md` | `{ document_id, id }` |
| `generate_uid` | reads other drafts | `type`, `field`, `locale`, `values`, `document_id` (opt.) | `notes/uid-slug.md` | `{ value }` |
| `check_uid` | reads other drafts | `type`, `field`, `locale`, `value`, `document_id` (opt.) | `notes/uid-slug.md` | `{ available }` |
| `describe_fields` | the web shows `*`, counters and defaults without a copy of the rules | `type` | `content::fields(type)` as a list | `{ fields }` |

- `create_entry` and `clone_entry` are one insert each in chunk 02; `clone_entry` gets
  `atomic: true` when 03-05 add the copies of its child rows (comment then). Field rule
  refusals come from the hooks and pass through whole (no `": "` in the messages).
- `type` checked with `content::is_type`; who may: any signed-in admin role, as
  `delete_entries`; chunk 09 narrows.
- If the implementer finds that a client `create(...)` does work on these Postgres tables,
  `create_entry` is still kept for single types and the default locale; say so.

### API (`api/admin.yaml`)

- Each content entity: `deny: { actions: [insert, delete] }` (inserts through `create_entry` /
  `clone_entry`, deletes through `delete_entries`); **update allowed**, with
  `writable:` = the type's editable fields only (article: title, description, slug, content;
  …). `document_id`, `locale`, `published_at`, `created_*`, `updated_*` stay readable, never
  writable.
- `params.columns` adds every editable field (`content` on `articles`), `created_by_id`,
  `updated_by_id` and the dotted `created_by.name`, `updated_by.name` (labels "Created by",
  "Updated by") for the Information box. The implementer checks the dotted read works although
  `admin_user` is the session identity table; otherwise returns the question.
- `actions:` add `create_entry`, `clone_entry`, `generate_uid`, `check_uid`, `describe_fields`.
- `waiting_by_type` unchanged (read only).

### How saving interacts with draft/published rows and `status`

- D&P types: a client save can only reach the draft row (the published-row rule above). Draft
  stays Draft; Published becomes **Modified** because the draft's `updated_at` is now later;
  publishing (06) copies the draft over the published row with the same `updated_at` and the
  status returns to Published.
- Non-D&P types: one row, always published, `published_at` re-stamped; no status shown.
- The list (01) shows the draft row, so it shows the saved values at once (live).

## How it is checked

- `tests/scenarios/edit-entries.yaml`: `create-draft`, `single-type`, `save-draft` (a table
  patch under the editor's session, as the client's `$flash()` makes it), `save-stale-copy` (two
  editors), `save-logo`, `hook-guards` (published row refused, identity, field rules).
- `writable:` is not visible to scenario tests: checked over the API (`api_status`, a client
  write of `published_at` refused `forbidden`, `smoke.mjs`).
- Desktop: Add and Details on `page/articles.yaml` produce the same rows, checked with
  `run_data_script`.
- Web: the browser on create, save, refusals, the status badge turning Modified, two tabs.

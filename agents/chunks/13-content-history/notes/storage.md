# Versions: Vantage's change log or a snapshot table

Specced 2026-12-17 from `refs/strapi` (v5.66.0) only: content history is a paid Strapi feature
(`cms-content-history`, Growth plan) and the user has no licence, so the reference Strapi never
shows it (agents/README.md, "Answered"). Nothing was opened in the browser or written in the
reference database.

## What Vantage already does

- `log_changes:` (application.yaml): every new, edit and delete through Vantage goes into a log
  table with `table`, `record`, `action`, `who`, `at`, `group`, and `before`/`after` JSON of the
  **changed fields only** (a whole row on new and delete). A log script can add columns
  (`entry_type`, `document_id`). The log table is read-only everywhere, not live, and a failed
  entry doesn't stop the change (`vantage-queries/references/audit-trail.md`,
  `vantage-application-settings/references/sessions-and-audit.md`).
- Atomic actions (`atomic: true`): several writes land together or not at all. Hooks can't write
  other rows.
- Script actions callable from the web (`db.run.<action>`), so the web can ask for a version
  right after a save. (Workflows, Vantage's background runner, were considered and left out of
  scope by the user, Q5.)
- Datasource rules: the editorial rule (chunk 09) narrows reads and checks writes on any table
  with a `locale` column and the owner stamp `created_by_id`.
- Live updates (`notify: true` on Postgres) and the WebSocket API carry new rows to the web.
- `expr:` columns and query tables in Postgres SQL (the status rule, `entry_queue`).

## What Strapi does

- Table `strapi_history_versions` (`server/src/history/models/history-version.ts`): one row per
  version per document × locale: `content_type`, `related_document_id`, `locale`, `status`
  (draft / published / modified), `data` (JSON: the **draft** row, deep-populated with its
  components, dynamic zones, relations as document id + locale, media), `schema` (JSON of the
  type's attributes then), `source` (admin-panel, admin-api, content-api, mcp), author columns,
  `created_at`, `created_by`.
- Written by a document-service middleware after `create`, `update`, `clone`, `publish`,
  `unpublish`, `discardDraft` (`services/lifecycles.ts` `shouldCreateHistoryVersion`), only for
  `api::` types, in an `onCommit` callback after the transaction; a failure is only logged.
- Restore (`services/history.ts` `restoreVersion`): a `documents.update` of the draft with the
  version's data, which itself records a new version.

## The two ways, compared

The question: can `log_changes:` give back a whole version of an entry (its row and its
component and block trees, 5 to 60 rows across up to 32 tables) so that it can be previewed and
restored in one atomic action, or do we need a snapshot table?

| need | `log_changes:` into a log table | `history_version` snapshot table |
|---|---|---|
| One card per save or publish (Strapi's list) | No unit to show. A web Save is several independent writes (the row patch, then each component insert, patch, delete); a client batch is not a transaction and a direct record write gets a `group` of its own. The list would be one line per row write, or a guess by time and author. | One row per version, written when the version happens. |
| The entry as it was at version V | Rebuilt by undoing every logged change newer than V on the draft row and on every component and block row that was ever under it (deleted ones included, found by stamps a log script adds), with old ids re-created and parents remapped. A Rhai replay per preview click; the cost grows with the version's age. | Read one row, `data` is the whole tree. |
| Status then (Draft / Modified / Published) | The same replay again over the published row and its tree. | Stored with the version. |
| Never silently wrong | A log entry that failed to write ("the change still saves", `app` feed ERROR) breaks every reconstruction older than it, with no sign. Columns a table key doesn't declare are not logged. | A missing snapshot means a missing version, never a wrong one. |
| Retention (Strapi: 90 days) | The log table takes no deletes from Vantage at all ("only the logger writes it"): expiry would be SQL outside the app. | An ordinary table: each new version deletes its entry's expired ones. |
| Restore, atomic | Possible (an atomic action applying the rebuilt tree). | The same atomic action, from `data`. |
| Live list | Not live; needs `refresh_interval:`. | Live like any table. |
| Who reads it | A log on its own datasource, guarded separately; every history read would need the entry's owner and locale stamped by a log script. | On `contrapi`, under the editorial rule like the entries (`locale`, `created_by_id`). |
| Scope | Every table of the project (an audit trail). | Only what history needs. |

**Decision: a snapshot table, `history_version`.** `log_changes:` answers "who changed which
field, when" (Strapi's separate, Enterprise *Audit Logs*, listed in `chunks.md` as a desktop-only
built-in); it does not answer "give me the entry as it was", which is what history and restore
need. If the user later turns on the audit log, the two live side by side, and
`history_version` takes `log_changes: false` (its rows are themselves a record of changes).

## Anti-patterns

| in Strapi | what we do |
|---|---|
| The version is written in an `onCommit` callback after the transaction; a failure is only logged, so history has gaps no one sees | Versions taken by an action are written **inside** its transaction. Plain web saves are best effort by the user's choice (Q5): the web asks for the version after the save, and a missed one is covered by the next (`snapshots.md`) |
| A duplicate version on publish is avoided by sniffing the request URL (`url.endsWith('/actions/publish')`) | Publish writes its own version; `snapshot_version` writes nothing when the draft's tree is unchanged, which a publish leaves it |
| The content type's whole schema is copied into every version (`schema` JSON) to tell new and removed fields | The snapshot's field names are compared with today's `content::fields` / `component_fields` (`restore.md`) |
| The author's name is looked up on every read, and reads "Deleted user" once the account is gone | The name is stamped with the version (`author_name`), beside `author_id` |

## Our design

### Table `history_version` (datasource `contrapi`, Postgres)

| column | type | holds |
|---|---|---|
| `id` | string, id (UUID v7, minted by Vantage) | |
| `entry_type` | string | content type key (`article`) |
| `document_id` | string | the entry's document |
| `locale` | string | the version's locale; NULL on `logo`, `redirection` (the editorial rule's key) |
| `status` | string, enum `draft`, `modified`, `published` | the entry's status right after the event; NULL on types without draft & publish (no badge) |
| `event` | string, enum `created`, `saved`, `published`, `unpublished`, `discarded`, `restored` | what made the version (ours; Strapi shows the source instead, Q3) |
| `taken_at` | timestamp | when |
| `author_id` | string, references `admin_name` (has_one `author`) | who; NULL for the desktop and imports |
| `author_name` | string | the name then: the person's name, the desktop's `session.user_name` (`rw@desktop`), or NULL when nobody is known (imported rows) |
| `created_by_id` | string | **the entry's** creator, copied from the draft row: the editorial rule guards the version by it (authors see the history of their own entries) |
| `tree_latest` | timestamp | the draft tree's latest `updated_at` when taken (`content::tree_stamp`) |
| `tree_rows` | int | how many component and block rows the tree had |
| `data` | string (JSON text) | the snapshot (below); never sent in lists |
| `changed_fields` | string | the labels of the fields that differ from the previous version, comma-separated ("Name, Perks › Text"); NULL on the first (ours) |
| `restored_from` | string | on `restored` versions: the id of the version brought back |
| `expires_at` | timestamp | NULL on the entry's newest version; set to `now() + retention` when a newer version is written, or when the entry is deleted (`retention.md`) |

- `tree_latest` + `tree_rows` are 07's "stamp and row count" (`translation.source_updated_at`,
  `source_rows`): the same test says whether the draft changed since the version.
- Index `(entry_type, document_id, locale, taken_at DESC)`; `notify` trigger like every table in
  `tests/schema.sql`.
- `log_changes: false` (see the decision).
- Table hooks:
  - `before_update`: only `expires_at` may change: `throw "A history version can't be changed"`
    (data integrity: a version is immutable; the desktop too).
  - `validate`: `entry_type` is a content type; `data` parses as JSON.
- The editorial rule (`datasource/contrapi.yaml`): `history_version` joins the owned list (its
  `created_by_id` is the entry's creator). Reads: everyone reads every version except a pure
  author, who reads the versions of the entries they created (as with the entries, Q5 of 09).
  Writes go through actions only (API `deny:`); the rule then checks the same rights as the draft.

### The snapshot (`data`)

```json
{
  "fields": { "name": "Starter", "price": 900, "...": "..." },
  "tree": [
    { "table": "button", "column": "plan_id", "parent": -1, "position": 0,
      "fields": { "text": "Buy now", "URL": "/buy", "...": "..." } },
    { "table": "perk", "column": "plan_perks_id", "parent": -1, "position": 0,
      "fields": { "text": "Basic analytics" } },
    { "table": "block", "column": "page_id", "parent": -1, "position": 2,
      "fields": { "component": "hero_block" } },
    { "table": "hero_block", "column": "block_id", "parent": 2, "position": 0, "fields": { "...": "..." } }
  ],
  "links": []
}
```

- `fields`: the draft row's `content::fields(t)` values (Strapi omits the same stamps:
  `FIELDS_TO_IGNORE`).
- `tree`: `content::component_tree` order (parents before children); `parent` is the index of
  the parent item, `-1` for the entry row; `fields` are `content::copy_columns(table)` (a
  block's `component` included). No row ids: a restore makes new rows (Strapi drops component
  ids for the same reason).
- `links`: the draft's relation link rows, as target `document_id` (+ locale), added when chunk
  03 lands; media file ids when chunk 08 lands. Empty until then.

### `lib/content.rhai` (one place, used by every writer)

- `snapshot_of(h, t, row)` → the map above, from one walk of the tree.
- `write_snapshot(h, t, row, event, status, author)` → the new version's id. Builds the snapshot
  and the tree stamp, compares it with the newest version of the same entry × locale
  (`changed_fields`, from `snapshot_items` of both), deletes the entry × locale's expired
  versions, inserts the row with `expires_at` NULL and sets the previous newest's `expires_at =
  now() + retention` (`retention.md`). `author` is `#{ id, name }` or `()`; `retention_days`
  is passed in from `app.history_retention_days`. Returns `#{ id, purged }`.
- `snapshot_items(t, data)` → `[#{ path, label, kind, value }]`, the same paths and labels as
  07's `translation_items` (`seo.meta_title`, `perks[2].text`,
  `dynamic_zone[0]:hero_block.title`), from the stored data instead of the live tree. Preview,
  `changed_fields` and the web diff all read it.
- `restore_snapshot(h, t, draft, data, user_id)` (`restore.md`).
- `newest_version(h, t, document_id, locale)`.

Every writer is an action run by the person (or the desktop), so the author is always the
session: no stamps on component rows are needed.

## How it is checked

- `scenarios/content-history.yaml` (parked here until the chunk is built): versions written by
  publish, unpublish, discard, restore and `snapshot_version`; their `status`, `event`, `data`,
  `changed_fields`, `expires_at`.
- `before_update` immutability: scenario step `version-is-immutable`.
- Who reads which versions: access test `tests/access/history_version.yaml` (09's format: each
  role reads, patch refused), not a scenario.

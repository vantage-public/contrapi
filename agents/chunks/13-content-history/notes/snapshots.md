# When a version is taken

Revised 2026-12-17 after the user's answers: **no background worker** (Q5). Every version is
written by an action: the content actions in their own transaction, and plain web saves by the
web calling `snapshot_version` right after the save.

## What Vantage already does

- Atomic script actions: publish, unpublish and discard already rewrite trees in one
  transaction (chunk 06); a version written there lands with them or not at all.
- Script actions run from the web as runs (`db.run.<action>.start(…)`), with a typed result
  (`returns:`) and `fail()` messages passed whole; `rate_limit:` on an action file.
- Saving in the web is a record write (`draft.$flash()`, 02 Q3), not an action; hooks can't
  write other rows.

## What Strapi does

- After `create`, `update`, `clone`, `publish`, `unpublish`, `discardDraft` on an `api::` type,
  for each locale the call touched, it reads the **draft** row (the only row on types without
  draft & publish) with its whole tree and writes a version with the status the document has
  **after** the call (`services/lifecycles.ts`). The newest version is the entry as it is now,
  marked "(current)".
- The draft `update` that publish makes is silenced (by the request URL); the publish writes the
  version.
- Content API writes are recorded unless `admin.history.contentApi.enabled` is false. Deletes
  record nothing; a deleted document's versions stay until they expire.
- Nothing is recorded for content that existed before history was switched on.

## Anti-patterns

- Versions written after the commit, failures only logged (storage.md): the content actions
  write theirs inside the transaction.
- Publish detected by the request URL: publish writes its own version.
- No first version for existing content: ours records a baseline (Q2).

## Our design

### Which writer takes which version

| event | where the change happens | who writes the version | `status` after | `event` |
|---|---|---|---|---|
| Save in the web | record writes (`$flash()` of the row and its components) | the web calls `snapshot_version` once the whole Save succeeded | the entry's status | `saved` (`created` when the entry × locale has no version yet) |
| Create, clone, create a translation, fill a translation | `create_entry`, `clone_entry`, `create_translation`, `save_filled_translation` | the action, inside its body (in its transaction when `atomic`) | the entry's status | `created` (`saved` for a fill of an existing locale) |
| Publish (one, bulk, several locales) | `publish_entries` | the action, per document × locale, after the copy | `published` | `published` |
| Unpublish | `unpublish_entries` | the action, per pair | `draft` | `unpublished` |
| Discard changes | `discard_draft` | the action | `published` | `discarded` |
| Restore | `restore_version` | the action (`restore.md`) | `modified`, or `draft` if never published | `restored` |
| Edits on the desktop, MCP, scripts | record writes | **nobody**: versioned at their next publish, restore or web save | | |
| Delete | `delete_entries` | nobody (as Strapi); stamps the entry's newest versions to expire (`retention.md`) | | |
| Mark translated | `mark_translated` | nobody: no content changes | | |

Every version is a snapshot of the **draft** row of that entry × locale (the only row on types
without draft & publish), as in Strapi, written by `content::write_snapshot` (storage.md) after
the action's last write, so the stamp is the tree as committed. Author: the session
(`session.user_id`, `session.user_name`); the desktop's own session gives `author_id` NULL and
its `user_name`.

### Action `snapshot_version` (web saves)

`kind: script`, label **Record version**, listed under the API's `actions:`,
`rate_limit: { per_second: 2, burst: 5 }`. Params `type`, `document_id`, `locale` (optional on
types without locales). Returns `{ created: bool, replaced: bool, version_id: string, purged: int }`.

1. `content::is_type(type)` else `fail("Unknown content type")`.
2. The draft (`version_row`); `()` → `fail("This entry no longer exists")` (deleted, or a row
   the person can't read: 09 Q8's one message).
3. Rights: `content::may_write_locale(session, locale)` (anyone who may save it); otherwise
   the editorial rule's own refusal on the insert. Reviewers never save, so never call it.
4. **Idempotent**: the newest version has the draft's tree stamp and row count →
   `{ created: false, version_id: <newest> }`; nothing written (a repeated call, or a Save that
   changed nothing).
5. **Coalescing**: the newest version is a `saved` or `created` one by the **same author**,
   taken less than **10 seconds** ago → it is deleted and the new one takes its place
   (`replaced: true`, keeping its `event`; `changed_fields` against the version before it).
   Versions stay immutable: a replacement is a delete and an insert. A `published`,
   `unpublished`, `discarded` or `restored` version is never replaced, nor another person's.
6. Otherwise `write_snapshot(h, t, draft, "saved" | "created", status, me)`, which also deletes
   the entry's expired versions (`retention.md`, `purged`).

### The web

- `EditView`'s Save (and ⌘S): after `$flash()` of the row and of every changed component and
  block succeeds, `db.run.snapshot_version.start({ type, document_id, locale })`. Not awaited
  by the UI: the toast "Saved document" doesn't wait for it.
- **Best effort** (the user's choice): if the call fails (connection lost, page closed), the
  save stands and that state has no version of its own; the next successful snapshot records
  the tree as it is then. A failure goes to the console only, no toast.
- 07's side-by-side translation Save and the "fill in" flow call it the same way.

### Baseline for existing entries (Q2: yes)

Action **`record_history_baseline`** (`kind: script`, desktop only: not in the API; toolbar
entry **Record first versions** on the desktop history page, desktop.md): for every entry ×
locale (draft rows; every row of types without draft & publish) that has no version, writes
one with `event` `created`, `status` the entry's, author the entry row's `updated_by_id` and its
name (NULL for imported rows: no "by"). Idempotent: a second run records nothing. Returns
`{ recorded: int }`. Run once when history is switched on (the implementer runs it on the seed
after the chunk lands, and `ingress.sh`'s seed path calls it through `run_data_script` or says
to run it). New entries made afterwards get their `created` version from the creating action.

## How it is checked

- `scenarios/content-history.yaml`: `history` (save snapshot, publish, unpublish),
  `snapshot-is-idempotent`, `quick-saves-coalesce`, `others-save-not-coalesced`,
  `snapshot-of-a-deleted-entry`, `nothing-new-after-publish`, `discard-writes-a-version`,
  `bulk-publish-one-per-pair`, `create-writes-a-version`, `baseline`.
- Web, live: a Save writes one version; two Saves 3 s apart give one; a Save with the network cut
  after the flash still saves.

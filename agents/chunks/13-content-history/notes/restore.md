# Restore a version

## What Vantage already does

- `atomic: true` on a `kind: script` action: the draft row, the deletion of its tree, the new
  tree and the new version land together, or nothing does (a `fail` or a hook's `throw` rolls
  everything back).
- The table hooks still run on every write the restore makes: field rules, the slug among
  drafts, one parent per component, the published-row lock (`lib/content.rhai`).
- The editorial rule (09) checks every write against the person's roles, languages and
  ownership, with its plain-sentence refusals; the desktop's own session has full access.
- `fail("…")` reaches the web client whole; the client's `run.error` carries it.
- Live updates: anyone with the entry open sees the restored values arrive (02's banner).

## What Strapi does

- `PUT /content-manager/history-versions/:versionId/restore` with `contentType`
  (`controllers/history-version.ts` `restoreVersion`): 403 unless the user may `update` the
  content type; 404 for an unknown or malformed id.
- `services/history.ts` `restoreVersion`: fields added to the type since the version are set to
  `null`; fields removed since are dropped; component ids are removed (new rows); relations
  whose target no longer exists and media no longer in the library are dropped; then
  `documents.update` on the version's document and locale, which writes the **draft** only and
  records a new version. The published version is not touched: the entry becomes Modified.
- Admin (`components/VersionHeader.tsx`): **Restore** is disabled for the current (newest)
  version and without update permission. Confirm dialog: "Are you sure you want to restore
  this version?" and, for a draft, that it overrides the draft; otherwise that it won't be
  published, overrides the draft and is saved as pending changes. Success: toast "Version
  restored.", then the edit view. Failure: "Could not restore version." / "An error occurred".

## Anti-patterns

| in Strapi | what we do |
|---|---|
| Restore checks only "may update this content type", not the entry: an Author (update with the is-creator condition) or a language-limited role can restore an entry they may not edit, because the check runs without the entry and the service then updates directly | The restore writes the draft under the editorial rule like a save; the body also checks the language first, for a clear message |
| Reading versions checks only "may read this content type": an Author can list another author's versions through the API | `history_version` rows carry the entry's owner and locale; the rule narrows reads like the entries |
| On failure, "Could not restore version." with no reason | The refusal's own sentence ("You may only change your own entries", the slug rule's message) |

## Our design

### Action `restore_version`

`kind: script`, `atomic: true`, label **Restore**, icon `History`.
Params: `version_id` (string). Returns `{ components: int, version_id: string }` (the new
`restored` version). Listed under the API's `actions:` (no row: see "Why not a row action").

Body, in order:

1. `let v = table("history_version").get(args.version_id)`; `()` →
   `fail("This version no longer exists")` (also when the rule hides it from a pure author: one
   message for "not yours" and "gone", 09 Q8).
2. `content::is_type(v.entry_type)` else `fail("Unknown content type")`.
3. Rights, before any write (the rule decides in the end; these give the early, plain message):
   `!session.is_desktop() && !content::may_write_locale(session, v.locale)` →
   `fail("You may not change entries in <Locale name>")`, or 09's reviewer sentence
   "Reviewers publish entries; they don't change them" when the person is only a reviewer. An
   author restoring someone else's entry is refused by the rule on the draft patch: "You may
   only change your own entries" (and can't read the version anyway).
4. `let draft = content::version_row(h, t, v.document_id, v.locale)`; `()` →
   `fail("This entry no longer exists in <Locale name>")` (deleted since; Q4).
5. The newest version of this entry × locale is `v` and the draft's tree stamp still equals
   `v`'s → `fail("This is already the current version")` (the web disables the button; the
   body says it for any other caller).
6. `content::restore_snapshot(h, t, draft, parse_json(v.data), user_id)`:
   - **Fields**: for each of today's `content::fields(t)`: the snapshot's value; a field the
     snapshot lacks (added since) → `()` (Strapi: null). Snapshot keys that are not fields any
     more are skipped. One `patch` of the draft; `normalise` stamps `updated_at`,
     `updated_by_id`.
   - **Tree**: `delete_tree` of the draft's current tree, then insert the snapshot's `tree` in
     order, parents first, mapping each item's index to its new id (as `copy_tree` maps ids);
     each insert keeps only today's `copy_columns(table)`; an item whose table is no longer a
     component type is skipped with its whole subtree. The insert hooks stamp position, entry,
     owner and locale.
   - **Links** (chunk 03) and **media** (chunk 08): a target document or file that no longer
     exists is left out and counted (`missing_relations`, `missing_assets`), as Strapi does.
   - Returns how many component rows it inserted.
   The published row and its tree are never touched: a published entry becomes **Modified**
   (its draft tree is newer); a never-published one stays **Draft**.
7. `content::write_snapshot(h, t, draft_after, "restored", status, me)` with `restored_from` =
   `v.id`. `status`: `modified` when a published row exists, else `draft` (types without draft
   & publish: NULL).

All in one transaction: a hook refusal (a restored slug now used by another draft: "Slug
"orbit" is already used by another article in English", 02's message) rolls back the tree and
the field patch; nothing changes and the message reaches the person.

### Who may restore

The same people who may **save** that entry × locale (09 roles-and-rights.md, "edit"):

| role | restore |
|---|---|
| Super Admin, desktop admin | every version |
| Editor | every version, within their languages when they have any |
| Author | versions of entries they created |
| Translator | versions in their languages |
| Reviewer | none (reviewers don't change entries) |

The web shows **Restore** from 09's `record_actions` answer for the entry's draft row: the
`save_entry` key ("may edit"), no new key. Without it the button is disabled with the hint "You
can't change this entry" (Strapi disables silently).

### Why not a row action

A row action on the API entity would be `history_versions.restore_version`, but an API row
action's `when:` can't read the session (FEEDBACK.md, 09), and the web already asks
`record_actions` for the entry. A project action with `version_id` is simpler to call from the
history page, the desktop and the scenarios.

### What the person sees

- Confirm dialog (mockups/history.html, state 3): title **Restore this version?**; text for a
  never-published entry: "Your draft will be replaced by this version."; for a published one:
  "Your draft will be replaced by this version. The published entry stays as it is until you
  publish again." Buttons **Cancel**, **Restore**.
- Success: toast **Version restored**, then the edit view of the entry (Strapi goes there too),
  status Modified or Draft.
- Refusal: the dialog closes, an error toast with the refusal's sentence; the page stays.
- Missing relations or assets (once 03/08 exist): the preview says how many will be left out
  before Restore ("2 missing relations"), as Strapi does.

### Not in this chunk

- Restoring a deleted entry or a deleted locale (Strapi can't reach those versions either:
  its History opens from the edit view only). The desktop history page shows them read-only
  until they expire. Postponed (Q4, answered 2026-12-17).
- Restoring several entries at once, or one field only.

## How it is checked

- `scenarios/content-history.yaml`: `restore-brings-back-fields-and-tree` (fields, perks back,
  CTA back, published row untouched, a `restored` version), `restore-current-refused`,
  `restore-refused-for-reviewer`, `restore-refused-for-translator-outside-language`,
  `restore-refused-for-other-author`, `restore-skips-unknown-fields`, `restore-is-atomic`
  (slug taken: nothing changes).
- Web: the browser on Restore, the toast, the edit view showing the restored values and the
  Modified badge; a second tab with the entry open shows the live banner.

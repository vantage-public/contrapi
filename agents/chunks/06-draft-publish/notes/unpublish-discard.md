# Unpublish and discard changes

Taking an entry off the site, and throwing away draft changes by going back to the published
version. Publish and the rules they share: `publish.md`. Scenarios:
`tests/scenarios/draft-publish.yaml` (`unpublish`, `unpublish-replace-draft`, `discard`,
`author-discards-own`, and their what-ifs).

## What Vantage already does

- All-or-nothing: `atomic: true` actions. The hooks judge every delete and insert they make.
- Deleting a published row's tree after the row is gone is already allowed by 04's
  `component_delete_refusal` (no entry → cleanup) and done by `delete_entries`; Postgres
  `ON DELETE CASCADE` does it too. Nothing new.
- A confirm before a destructive action is the web's own dialog (Ark UI), as 01's delete.

## What the user sees in Strapi

- Edit view ⋯ menu: **Unpublish** (danger), enabled when the entry is Published or Modified and
  the user may publish. Published: unpublishes at once. **Modified**: a dialog "Confirmation" /
  "Are you sure?" with two radios **Keep draft** (default) and **Replace draft**, Cancel /
  Confirm.
- ⋯ menu: **Discard changes** (danger), enabled only when Modified and the user may update; a
  dialog "Confirmation" / "Are you sure?" (03 adds the line about draft relations being lost).
- After either, the badge and the Information box follow.

## What the original's code does

- `collection-types.ts:unpublish`: permission `explorer.publish` (as publish); with
  `discardDraft` also `explorer.update`; in a transaction `discardDraft` first, then `unpublish`.
- `repository.ts:unpublish`: deletes the published rows of the document (in the locale), their
  components with them.
- `repository.ts:discardDraft`: refuses when no published version exists ("Cannot discard the
  draft: the document has no published version to restore"); **deletes the draft row and creates
  a new draft** from the published row (new draft id), components re-created, relations synced.
- `collection-types.ts:bulkUnpublish`: finds the published rows of the documents; refuses the
  whole call (`forbidden`) if one isn't the user's to publish; unpublishes each once.

## What the database shows

Unpublish leaves only the draft row (as the seed's draft-only documents, e.g. article
`p6khbwj0s2g1y8xgtl8rpsys` en: draft id 1 only). Discard re-creates the draft: its id changes.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| Discard deletes the draft and inserts a new one (new id): an editor with the entry open loses it; links to the draft are re-synced | The draft is **updated in place** (same id); only its trees are replaced by copies. The open edit view simply shows the restored values live |
| Unpublishing a Modified entry hides "Replace draft" behind a second dialog step | Same two radios, kept (familiar); the default is the safe one (Keep draft) |

## Our design

### `action/unpublish_entries.yaml` (new; `kind: script`, `atomic: true`, label "Unpublish", icon `CircleOff`)

- params: `type`, `document_ids` (array), `locale` (required on localized types),
  `replace_draft` (bool, optional, default false); returns `unpublished: int`, `components: int`.
- Body:
  1. role as publish → `fail("You may not unpublish entries")` for authors and other roles.
  2. type checks as publish (`Unknown content type`, `… has no draft & publish`), ids not empty,
     at most 100, locale named.
  3. the published rows of the documents in the locale; none at all →
     `fail("These entries aren't published")`; documents without one are skipped (a bulk
     unpublish of a mixed selection unpublishes the published ones, as Strapi).
  4. `replace_draft`: for each, first the discard below (same code, `lib`).
  5. collect each published row's tree (`component_tree`), delete the published rows, then
     `delete_tree` (children first; allowed because the entry row is gone).
  6. return the counts.
- No flag is needed: nothing is written under a published row that still exists.
- Single types (global): unpublish allowed, as in Strapi (the site then has no global in that
  locale; Q7).
- Relations (03, later): the published row's link rows go with it (cascade, and the action
  deletes them as `delete_entries` does).

### `action/discard_draft.yaml` (new; `kind: script`, `atomic: true`, label "Discard changes", icon `Undo2`)

- params: `type`, `document_id`, `locale` (required on localized types); returns `components:
  int`.
- Body:
  1. type checks; the draft and the published row of the document in the locale; no draft →
     `fail("This entry no longer exists")`; no published row →
     `fail("Nothing to discard: this entry has never been published")`.
  2. who: `content::may_change(session.role, session.user_id, [draft])` (Super Admin and Editor
     any, Author own; the desktop any) → else `fail("You may only change your own entries")`
     (Strapi: discard needs update, which the Author has on own entries).
  3. `patch(draft.id, <published row's fields(type)> + updated_at: published.updated_at)`: the
     hook keeps an explicitly given `updated_at` (02) and stamps `updated_by_id` with the person
     discarding. The draft's own rules apply (draft rules; the restored slug must be free among
     the locale's drafts: `Slug "orbit" is already used by another article in English` if another
     draft took it meanwhile).
  4. `delete_tree(h, component_tree(h, type, draft.id))`, then
     `copy_tree(h, type, published.id, draft.id, true)`.
  5. return `#{ components: n }`.
- Afterwards `status` reads Published (`status.md`: same entry stamp, same tree stamps and size).
- Relations (03, later): the published row's links copied back onto the draft (03's
  consistency.md); Strapi's line "N linked entries are still in draft. Discarding will remove
  those relations" belongs there.

### `lib/content.rhai`

- `restore_draft(h, t, draft, published, user_id)`: steps 3-4, shared by `discard_draft` and
  `unpublish_entries` with `replace_draft`.
- `may_publish(role)`: `super_admin`, `editor` (publish and unpublish).

## How it is checked

- Scenarios: `unpublish` (published row and trees gone, draft and its trees untouched; again →
  "These entries aren't published"; publish again inserts a new published row with copies),
  `unpublish-replace-draft`, `author-may-not-unpublish`, `discard` (draft id kept, values, trees
  and stamps from the published row; the published row untouched), `discard-never-published`,
  `author-discards-others`, `author-discards-own`.
- Browser: Modified entry → Unpublish shows the two radios; Discard changes on a Published entry
  is disabled.

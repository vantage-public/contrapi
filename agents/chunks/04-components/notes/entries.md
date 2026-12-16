# Components when an entry is deleted, duplicated or published

Storage and the hooks: `storage.md`. Scenarios: `tests/scenarios/components.yaml`
(`delete-carries-components`, `clone-carries-components`, `author-clones-others-plan`,
`publish-carries-components` skipped until 06).

## What Vantage already does

- Several writes landing together, all or nothing: `atomic: true` on the action. Both actions
  exist (`action/delete_entries.yaml`, `action/clone_entry.yaml`); we extend them.
- The hooks run on every insert and delete the actions make, so the copies and deletions obey
  the same rules as the web's writes.

## What the original does

- Delete (`document-service/entries.ts:delete` → `components.ts:deleteComponents`): loads the
  row's whole component tree and deletes it with the row; `*_cmps` rows cascade.
- Duplicate (`content-manager/server/src/controllers/utils/clone.ts`, `repository.clone`):
  the copy is created from the source with its components deep-populated and their ids
  stripped, so every component and nested component is a fresh copy, same order.
- Publish (`repository.ts` publish): deletes the old published row (its components go) and
  creates a new published row from the draft, components cloned.

## Anti-patterns

- Publishing replaces the published row and all its component rows with new ids. → 06 keeps the
  published row's id; only its components are replaced by copies of the draft's.

## Our design

### `delete_entries` (extend; already `atomic: true`)

After the permission check and before any delete:

1. collect, for every doomed row, its component tree: breadth first through
   `content::child_places(<type or component>)`, listing `table(child).where(column, id)`;
2. delete the entry rows (as now);
3. delete the collected component rows **children first** (the reverse of the collected order).

Step 3 after step 2 because the component hooks refuse a write under a published row; once the
entry row is gone the walk finds no parent and allows the delete (cleanup). In Postgres the
parent FKs `ON DELETE CASCADE` remove them in step 2 already; step 3 then finds them gone, which
is fine (scenario tests don't run cascades, so the action does it). `returns` gains
`components: int` (rows deleted in step 3).

### `clone_entry` (extend; becomes `atomic: true`)

After the new row is inserted (its owner is the person duplicating), copy the source draft's
component tree onto it: breadth first through `child_places`, each source row's fields (not
`id`, `updated_at`) inserted with the new parent's id in the same parent column and the same
`position`; children follow their copied parent (keep a map old id → new id). The copies pass
the hooks because the new entry is a draft owned by the caller. Fields that wait for 03 / 08
(navbar logo, seo meta image) are copied by those chunks. `returns` gains `components: int`.

Single types (global, blog_page, product_page) aren't duplicated (02), so navbar and footer are
never copied by duplicate; publish (06) needs the same tree copy: put the copy in one place
(`lib/content.rhai` can't call `table()`, so a shared action `copy_components(type, from_id,
to_id)` called by `clone_entry` and 06's publish is the implementer's choice; say which).

### Publish, discard (chunk 06, what it must carry)

- Publish: the published row's component trees are deleted (children first) and replaced by
  copies of the draft's, inside the publish action. The component hooks refuse writes under a
  published row; 06 decides how publish gets through, as for 03's links (recommended there: the
  published-row check as a rule script for the `admin` API with an exception for the publish
  action, so the desktop and the action pass). The copies are validated as published: a
  required field inside a component (seo meta title) left empty on the draft refuses the
  publish with `Meta title is required`.
- Unpublish: as delete for the published row's trees.
- Discard draft changes: the draft's trees are replaced by copies of the published row's.
- "Modified" after a component-only change: Q3.

# Zones when an entry is deleted, duplicated or published

Storage and hooks: `storage.md`. Scenarios: `tests/scenarios/dynamic-zones.yaml`
(`delete-entry-carries-zone`, `author-deletes-others-product`, `clone-carries-zone`,
`author-clones-others-product`, `publish-carries-zone` skipped until 06).

## What Vantage already does

- All-or-nothing writes: `atomic: true` on `delete_entries` and `clone_entry` (both exist).
- The walk over a component tree: 04's `component_tree` and `copy_components` in
  `lib/content.rhai` follow `child_places`, so blocks and their contents are reached once the
  catalogue lists `block` (`storage.md`). Nothing new to write but the two catalogue helpers.
- The hooks judge every insert and delete the actions make.

## What the original does

- Delete (`entries.ts:delete` → `components.ts:deleteComponents`): deletes the zone's component
  rows (each type's table, then nested) with the entry; the `*_cmps` rows cascade.
- Duplicate (`controllers/utils/clone.ts`): the copy is created from the deep-populated source
  with ids stripped, so each block and nested component is a fresh copy in the same order.
- Publish: the published row and its zone are deleted and recreated from the draft.

## Anti-patterns

- Publishing recreates the published row with new ids (04's note). → 06 keeps the row; only its
  zone is replaced by copies.

## Our design

- `delete_entries`: unchanged code. With `block` in `component_types()` the collected tree is
  page → blocks → each block's content row → its nested rows, deleted children first after the
  entry rows. `components` in the result counts blocks too (Home draft + published: 15 rows in
  the fixture). In Postgres the FKs cascade the same way.
- `clone_entry`: unchanged code. `copy_components` copies blocks first (with `component` and
  `position`, through `copy_columns`), then each content row with the new `block_id`, then the
  nested rows, keeping 04's old id → new id map. Relation fields inside blocks (03) and media
  (08) are copied by those chunks.
- `component_tree` reads only the block's own type (`child_places_of`), so duplicating Home (8
  blocks) reads 8 content tables, not 96.
- Publish, unpublish, discard (06): the same tree copy and delete as for 04's components; the
  zone needs nothing of its own. The published zone's blocks are replaced, not merged (Strapi
  does the same).

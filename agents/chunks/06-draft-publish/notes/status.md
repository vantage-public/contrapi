# Status: Draft, Published, Modified over the whole tree, live

The badge in the list and the edit view, the menu dots, and how they follow component and block
changes (04's Q3 decision) and other people's publishing without a reload.

## What Vantage already does

- A computed column read with every row: the `status` `expr:` on the 7 D&P tables (01), filtered
  and sorted by the API like any column. We change its definition, not its place.
- Live updates per table: `notify: true` and the `app_notify` trigger send `<table>_changed`;
  a table whose columns read other tables names them in `postgres: { listen: [...] }`
  (`vantage-persistence-postgres/references/limits.md`), and its open lists and records re-read
  when any of them changes. Nothing to build but the lists.
- Badge colours and labels (01's `StatusBadge`). Nothing to build.

## What Strapi does

- `content-manager/server/src/services/document-metadata.ts:getStatus`: Draft without a published
  row; Modified when the draft's `updatedAt` is later than the published row's; else Published.
- Every Strapi save rewrites the whole entry, so a component-only change moves the entry's
  `updatedAt` and the entry reads Modified. Ours writes only the component row (04), hence 04 Q3:
  "status takes the latest `updated_at` of the entry row and its component rows".
- The list refetches after an action; other people's changes appear on the next fetch.

## What 01's status misses today

`status` compares the draft row's `updated_at` with the published row's. A perk renamed, a block
added, reordered or removed on the draft leaves the draft row untouched, so the entry still reads
Published. Deleting a component stamps nothing anywhere, so a "latest `updated_at`" alone can't
see it either.

## The rule (binding)

For an entry row `r` of type `T`:

- `tree_latest(r)` = the latest of `r.updated_at` and the `updated_at` of every component and
  block row in `r`'s trees (any depth);
- `tree_rows(r)` = how many component and block rows `r`'s trees have.

On the draft row: no published row in its document and locale → **draft**;
`tree_latest(draft) > tree_latest(published)` **or** `tree_rows(draft) != tree_rows(published)`
→ **modified**; else **published**.

Why it holds: every component write stamps `updated_at = now()` (04's `component_normalise`,
position changes included); publish and discard copy rows **with their stamps**
(`copy_tree(…, keep_stamps: true)`) and copy the entry's `updated_at`, so right after either the
two trees have the same latest stamp and the same size. A later edit or insert raises the draft's
latest; a removal changes the count; a removal plus an edit raises the latest. A save that changes
nothing stamps nothing (02's anti-pattern fix), so it doesn't turn an entry Modified.

## Our design

### Each component row knows its entry (all component tables and `block`)

The trees are up to four levels deep (link → social_icon_link → form_section_block → block →
blog_page). An `expr:` can't walk that, and the SQL builder has no `UNION` / `WITH`
(`vantage-persistence-postgres/references/limits.md`). So:

- every component table and `block` gets `entry_type` (string, label "Entry type") and
  `entry_id` (int, label "Entry"), stamped in the `before_insert` hook from 04's walk
  (`content::entry_of`), never written by a client (not in `writable:`), never changed (04's
  `component_moved` treats them as parent columns: `A component can't move; remove it and add a
  new one`). They are a fact fixed at insert, like the parent column itself: a component never
  moves and an entry row never changes between draft and published.
  Index `(entry_type, entry_id)` on each table. `lib`: `content::entry_root(h, k, record)` →
  `#{ entry_type, entry_id }`.
- Seed (`tests/make_seed.py`) and fixtures fill them from the parent chain. Scenario fixtures may
  leave them out: nothing a scenario asserts reads them.

### `entry_tree_row`: every tree row in one read

A Postgres view in `tests/schema.sql`, plain schema (no logic but a `UNION ALL`):

```sql
CREATE VIEW entry_tree_row AS
  SELECT id, entry_type, entry_id, updated_at FROM seo
  UNION ALL SELECT id, entry_type, entry_id, updated_at FROM navbar
  -- … one line per component table and block (32 after 05)
;
```

Component ids are already unique across tables (`<table>:<16 hex>`), so `id` is the row id.
`table/entry_tree_row.yaml`: read-only (`deny: { actions: [insert, update, delete] }`), columns
`id` (string, id), `entry_type`, `entry_id`, `updated_at`; no page, no API entity. FEEDBACK.md
entry: "a query table can't `UNION ALL` several tables; a view stands in" (`vantage-limits`). The
list of tables in the view and `component_types()` must agree: the implementer adds a check
(`run_data_script` comparing both) to the verification notes.

### `status` and friends on the 7 D&P tables

- `status` `expr:` = the rule above, with correlated subqueries over `entry_tree_row`
  (`entry_type = '<type>' AND entry_id = <row id>`) for the draft row and for its published
  sibling (same `document_id`, locale `IS NOT DISTINCT FROM`, `published_at IS NOT NULL`). Same
  enum and labels as 01. The implementer writes the SQL; `preview_query` on `articles` shows it.
- `published_version_at` (01) unchanged.
- `postgres: { listen: [<own table>, <every component table and block that can live under this
  type>] }`, so a component edit, a block reorder or a publish re-reads the list rows and the
  open draft. Per type: article → seo, block + its 05 tables (related_articles_block, cta_block
  and their children, button); global → seo, navbar, footer, link; page → seo, block and every
  `*_block` and nested table; plan → button, perk; product → perk, block, related_products_block,
  cta_block, button; redirection → itself only; testimonial → person. `lib` can't feed YAML, so
  the lists are written out; the implementer generates them once from `child_places` and pastes.
- `table/waiting_by_type.yaml` (menu dots, 01): reads the same rule (draft or modified rows per
  type and locale) and listens to the same tables.

### Where it shows

- List (01): the Status column; Strapi's colours (Draft secondary, Published success, Modified
  alternative).
- Edit view (02): the badge under the title; the Information box's Updated line uses
  `tree_latest(draft)` (exposed as `content_updated_at` on the draft, an `expr:` beside `status`)
  so a component edit shows "Updated just now".
- Bulk publish table (`bulk.md`): the list row's status.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| Status follows component changes only because every save rewrites every row of the entry | Status reads the tree; saves stay one row each (04) |
| Other editors see a status change on their next fetch | Live: the list listens to the entry's tree tables |

## How it is checked

Status is a computed read, not a scenario (scenario tests don't compute `expr:` or views):

- `run_data_script` on the live seed: rename a perk of a published plan's draft → that plan's
  draft row reads `modified`; publish it → `published`; delete a perk on the draft → `modified`;
  discard → `published`. Same with a block reorder on the home page.
- `preview_query` on `articles` with `status` to read the SQL; `query_stats` before and after on
  the list page (performance pass: the status subqueries use the `(entry_type, entry_id)` index).
- Browser, two tabs: a perk changed in one turns the list badge Modified in the other.

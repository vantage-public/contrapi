# Both sides, and what every entry action does with relations

Keys, link components, hooks: `storage.md`. Component fields: `component-relations.md`.
Scenarios: `../scenarios/relations.yaml`. Re-specced 2026-12-22 against what chunks 06, 07, 09,
13 and 14 built (`lib/content.rhai`).

## What Vantage already does

- Both sides read the same rows: `article.categories` / `category.articles` are two has_many
  over one link table; `plan.product` / `product.plans` a has_one and a has_many over one column.
  No second copy to keep in sync. Nothing to build.
- Several writes landing together: `atomic: true` on every action below (they already are).
- Links are link components (`storage.md`): every helper that walks an entry's tree
  (`component_tree`, `copy_tree`, `delete_tree`, `snapshot_of`, `restore_snapshot`,
  `entry_tree_row`) walks them. Most of this note is therefore "nothing to add"; the rest is
  four small additions, named below.

## Two-sided relations

- article↔category: one `article_category` row is the relation for both sides; it carries
  `position` (the article's list) and `article_position` (the category's list). Writing it
  from either edit view is the same write under the **article** row (scenarios
  `article-categories`, `category-articles`).
- product↔plan, product↔category: the column on the plan / category is the relation; the
  product's lists are has_many over it ordered by `product_position` (scenario `two-sided`).
- Which version reads which: `storage.md`, "The key decision". Strapi's admin shows the same.

## Publish (`publish_entries`, `release_publish` → `content::publish_draft`)

- Nothing to add. `publish_draft` copies `fields(t)` (now with `product_document_id`) and
  `copy_tree` copies the draft's links under the published row with the same `position` and
  `article_position`; `component_before_insert` stamps them `is_list_row = false` from the
  published row. The published row keeps its id (06), so nothing pointing at it moves.
- The published row's old links go with `delete_tree(component_tree(pub))` before the copy,
  like its old components (the row is open with `publishing`, so the lock lets them through).
- A link to a target with no published version reads nothing on the published side and appears
  once the target is published, without republishing the source (Strapi gets the same through
  `bidirectional-relations.ts`). `product_position` is copied too (`publish_draft` gains it with
  the other relation position columns: `content::position_columns(t)` → `["product_position"]`
  on plan and category, `[]` elsewhere; `restore_draft` and `clone_entry` use the same list).
- **Addition 1, the warning (06's web.md):** read action `count_draft_relations(type,
  document_ids, locale)` → `#{ count }`: over each draft's relation targets of D&P types
  (`plan.product`, the article's categories are not D&P, component links to plans, articles,
  products, testimonials), how many have no published row in that locale. The web shows Strapi's
  dialog before `publish_entries` when `count > 0`: "This entry is related to N draft entries.
  Those relations will not be included in the published version. After publishing the related
  entries, republish this entry to include those relations." ours says, truthfully, "They will
  appear on the live site once those entries are published." with **Publish** / **Cancel**
  (Strapi's "Publish without relations" does the same as Publish in ours: nothing is dropped).
  Bulk publish shows the total. Discard's confirm needs no line (discard restores the published
  links, nothing goes public).
  - Built (48a2769): `content::draft_relation_count` counts each target document **once per
    entry** (a plan in two pricing blocks of one page is 1); bulk publish adds the entries up.
    The action takes `locale` or `locales` (`content::locale_pairs`, as `check_publish`), at most
    100 entry × locale pairs, and writes nothing. A failed count publishes without asking.
  - Wording, the same on every path (edit view's Publish, bulk Publish's confirm, Publish
    Multiple Locales' line under the table): "This entry is related to N draft entries. They will
    appear on the live site once those entries are published." ("1 draft entry … It will appear …
    once that entry is published"; "These entries are" / "These locales are" for several).
- Q2 (open): a product-side change (adding a plan to a product, reordering its plans) is a change
  of the plans; it goes public when the **plan** is published, not the product.

## Unpublish (`unpublish_entries` → `content::unpublish_version`)

- Nothing to add: the published row's tree, links included, is deleted with it.
- Sources pointing at the unpublished target: nothing happens. Their published rows read no
  target until it is published again (Strapi drops those links and its bidirectional sync
  re-creates them on republish; the visible result is the same).

## Discard draft (`discard_draft` → `content::restore_draft`)

- Nothing to add: the draft's tree (links included) is replaced by copies of the published tree
  with their stamps, and `fields(t)` + `position_columns(t)` are copied back, so the status
  reads Published again (relations included).

## Delete (`delete_entries`, `delete_locale`)

- The deleted rows' own links: in their trees (`component_tree` → `delete_tree`), nothing to add.
- **Addition 2, links pointing at deleted targets:** `content::unlink_target(h, t,
  document_id, locale)` runs after the target rows are gone, in the same atomic run, for every
  link table and to-one column whose target type is `t`: deletes the link rows with that
  target document **in that locale** (any locale when the target type isn't localized), on every
  version; clears `product_document_id` / `logo_document_id` (and `product_position`) on the
  rows that point at it. Returns how many it changed (the actions add it to their counts).
  - The published-row lock: the delete actions open the rows they clean with the `publishing`
    flag, as publishing does (set first, cleared last), and only the actions listed in each
    table's `publishing` invariant (publish, release, delete_entries, delete_locale and the
    content API's create, update and delete) may set it. No read decides it: what a caller can
    or can't see never opens the lock (security review, 2026-12-24).
  - Rights: editors and super admins pass the editorial rule in the target's language (a link
    has its source's locale, the same as the target's). An author deleting their own category
    clears links under other people's articles; `delete_entries` already runs with the author
    exception (its body is the boundary: `delete_scope` limits what the author may delete, and
    the cleanup touches only links to what was deleted). `delete_locale` is super admin only.
  - A deleted locale of a target (French "contenu" deleted) removes French links only; links to
    other locales of the document stay.
  - Built (48a2769): `unlink_target` does nothing while the target document still has a row in
    that locale (deleting only the published version of a localized target, or its draft while
    the published row stays, leaves the links). `unlink_rows` runs it once per document × locale
    of the deleted rows. `delete_entries`, `delete_locale` and the content API's `strapi_delete`
    all call it; `delete_entries` returns `unlinked`, and the toast says "Deleted document. 2
    relations from other entries removed".
  - Cleanups keep the source's stamps: `keep_cleanup_stamps` (the `before_patch` of plan,
    navbar, footer) drops `updated_at` and `updated_by_id` from a patch that only clears
    relations while the row (or the component's entry) is open by a delete action's flag, so
    both versions lose the same pointer, the status doesn't turn Modified and nobody reads as
    having edited the entry. A category has no draft & publish and no flag: its cleanup stamps it
    like any change.
    Link rows are deleted, so they have no stamps to keep; the entry's `content_updated_at`
    (the tree's newest stamp) doesn't move either.
- Why clean up at all, when a link to a missing row reads nothing anyway: a later translation
  of the target into that locale would revive old links (the document id returns); Strapi's
  cascade drops them. Scenarios `delete-cleans-relations`, `author-deletes-own-category`.

## Duplicate (`clone_entry`)

- Storing side: nothing to add. `copy_components` copies the draft's links (article categories,
  component links) under the copy, same positions; the copy's `article_position` goes last in
  each category's list (the link `before_insert` default: `clone_entry` doesn't send it, so
  `copy_columns` for `article_category` leaves `article_position` out when `keep_stamps` is
  false; publish and discard copy it). `product_document_id` is a field: copied, with
  `product_position` = last + 1.
- Strapi refuses to clone a product whose plans or categories would leave it (one-to-many
  inverse): ours copies `fields(product)` only, so the copy has no plans or categories and the
  originals keep theirs; no dialog needed (chunk 02's "can't be duplicated directly" dialog
  stays for components only, as built).
- **Addition 3, category clone:** Strapi copies the many-to-many inverse side too
  (`clone-relations.ts`): the article **drafts** that list the source category in its locale get
  a link to the copy, last in each article's list, and in the source's order in the copy's
  list. `clone_entry` adds this for `category` only (one loop over `category.articles`).
- Scenario `clone-relations`.

## Translations (chunk 07: `create_translation`, `save_filled_translation`, `delete_locale`)

- A new translation starts with no relations (Strapi), the default.
- "Fill in from another locale" (`from_locale`): `copy_tree(h, t, source.id, new_id, false)`
  already copies the links; `component_before_insert` re-stamps them with the new locale, so
  they point at the same documents in the new locale. **Addition 4:** `copy_tree` gains an
  option `#{ drop_missing_targets: true }` (07's create_translation passes it): a link whose
  target has no row in the destination locale is skipped, a to-one field pointing at one is
  left empty, and `copy_tree` returns `#{ rows, dropped_links }`; the action returns
  `dropped_links` as 07 specced, and the web says "N related entries have no <Locale> version
  and were left out". (Without the option the link hook would refuse the copy.)
- The translation worklist's "outdated" (07): a relation change isn't text to translate. The
  translation walk (`translation_walk` / `tree_items`, which also gives 07's stamp) skips link
  places and kind `relation` fields, so adding a category to the English article doesn't mark
  the French one outdated. The status (`entry_tree_row`) and history still count them.
- Side by side (07): relation fields are not shown in the translation editor (nothing to
  translate); the target locale's own relation field is edited in its edit view.

## Content history (chunk 13: `snapshot_version`, `restore_version`, `version_preview`)

- Snapshots: link rows are tree items (`table`, `column`, `parent`, `position`, `fields` =
  `copy_columns`: the target document id, and `article_position`); to-one relations are in
  `fields`. The `links: []` key stays empty (kept for old versions' shape). Nothing to add.
- Restore (`restore_snapshot`): links come back as tree rows. A target that no longer exists in
  the draft's locale is skipped and counted (`missing_relations`, as 13 specced); a to-one
  pointing at one is restored empty and counted. `restore_snapshot` returns `#{ rows,
  missing_relations }`.
- `version_preview`: `missing_relations` counted the same way; relation items show the target's
  title (`content::link_titles(h, items, locale)`: **one read per target type**, `document_id in
  [...]` in the version's locale, the draft's title when both versions are there), "Untitled" for
  a target without one, "(deleted)" when missing.
- Wording (48a2769): the preview says "2 related entries no longer exist and won't be restored.";
  the restore toast "Version restored. 1 related entry no longer exists and couldn't be restored".
- Labels: `Categories 2`, `Dynamic zone 3 (Pricing) › Plans 1` (the tree item paths as 13
  builds them).

## Releases (chunk 14)

- Nothing to add. Strapi orders a release's publishes by relation dependency
  (`publish-order.ts`, a relation's target before its source) because its links point at row
  ids that publishing replaces. Ours point at documents and published rows keep their ids, so
  the order changes nothing: `release::run_order` stays as built; its comment "arrives with
  chunk 03" becomes "not needed: links point at documents (03 consistency.md)".
- `release_readiness` doesn't warn about draft relations (Strapi neither).

## Review workflows (chunk 12) and roles (chunk 09)

- Linking is editing the storing entry: the same rights, the same stage rules. Nothing to add.
- Q1 (open): whether the owner of the **other** side may also link (`questions.md`).

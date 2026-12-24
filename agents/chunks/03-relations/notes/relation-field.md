# The relation field in the web edit view, and relation columns in lists

Storage, keys and rules: `storage.md`. Component relation fields: `component-relations.md`.
Scenarios: `../scenarios/relations.yaml` (the writes; this note's reads and display are checked
live, below). Re-specced 2026-12-22.

## What Vantage already does

- Reading the related entries: the model's has_many collection (`article.categories`,
  `product.plans`, `pricingBlock.plans`), live, sorted by the server; target names come as
  dotted columns on the link (`category.name`) or are the target's own records
  (`product.plans`). Nothing to build.
- Picker options: the target's existing list entity (`products`, `categories`, …) with `where`
  on `locale`, `is_list_row: true`, `search_text` `like`, `document_id` `not_in`, and a
  `window()`; the same entity and filters the list view uses. Nothing new on the server.
- Saving: link rows are `create()` / `patch()` / `delete()`, a to-one is a field of the entry's
  draft; refusals arrive with the hook's message. The edit form's `ComponentDraft`
  (`web/admin/src/components/edit/componentDraft.ts`, chunk 04) already stages a tree of rows
  and saves inserts parents first, patches, deletes children first: **link rows are rows of
  that tree** (a to-many relation is a repeatable list whose rows have one field). Nothing new
  in the save path.
- Status badges: each D&P entity serves `status` (draft / published / modified).

What is ours: the field component (picker, ordered list, drag, badge), the inverse-side writes,
and the related-entry dialog.

## What the user sees in Strapi

`/admin/content-manager/collection-types/api::article.article/<documentId>?plugins[i18n][locale]=en`,
field "Categories" (Strapi 5.66 source):

- Label with the count, "Categories (3)".
- A combobox, placeholder "Add or create a relation", searching the target's main field as you
  type, 10 options per page, more on scroll, each with the target's status badge; "No relations
  available" when empty, "Relations are loading" while loading.
- To-one (manyToOne, oneToOne): picking replaces; no drag handle.
- To-many: rows with a drag handle ("Drag"), the target's main field as a link (opens the
  related-entry dialog), the status badge (D&P targets: Draft, Published, Modified), Remove ×
  ("Remove"). 5 rows, then "Load More". Keyboard reorder: Space to grab, arrows, Space to drop,
  Escape to cancel, announced ("{item}, moved. New position in list: {position}.").
- Changes are staged and saved with the entry's Save; the unsaved-changes guard covers them.
- The related-entry dialog: the target's edit form ("Edit a relation"), its own Save, "Go to
  entry" to open the full page. **Q4 answered (2026-12-16): keep the dialog.**
- The Published tab shows relations read-only.
- Lists: category list "Product" (name) and "Articles" ("3 articles" button with a popover);
  article list "Categories" the same way.

## Anti-patterns, and what we do instead

- Paging a handful of related entries 5 at a time with "Load More", and diffing staged changes
  against pages that may not be loaded: the field loads the whole list (LaunchPad's longest is
  10 logos in a brands block) and scrolls after 5 rows (Q6).
- Positions sent as `{ before: <documentId> }` that the server turns into fractions: the field
  knows the final order and writes integer positions for the rows that moved.

## Our design (names binding)

### What `describe_fields` sends (`content::form_fields`)

A relation field: `#{ name, kind: "relation", label, target, target_entity, target_title,
to_many, single, entity, column, target_column, position_column, inverse, target_dp }`.

| field | entity (rows written) | column (parent) | target_column | position_column | inverse |
|---|---|---|---|---|---|
| article.categories | article_categories | article_id | category_document_id | position | false |
| category.articles | article_categories | (the article draft's id) | category_document_id | article_position | true |
| plan.product, category.product | the entry itself | | product_document_id | | false (to-one) |
| product.plans | plans | | product_document_id | product_position | true |
| product.categories | categories | | product_document_id | product_position | true |
| block / card / navbar / footer relations | `component-relations.md` entities | `<source>_id` | `<target>_document_id` | position | false |

### Components (`web/admin/src/components/edit/relations/`)

- `RelationField`: one per relation field in the layout (replaces the "Relations arrive with
  chunk 03" placeholder in `fields.tsx` and 05's "Relation, waits for 03" in component and
  block editors). Props: the field rule, the entry (type, document id, locale, draft row), the
  `ComponentDraft` list key it edits, `readOnly`. Renders "<Label> (<count>)",
  `RelationPicker`, then `RelationList` (to-many) or `RelationItem` (to-one).
- "Create a relation" (Q5, built 2026-12-24): a button under the picker's options, for people who
  may create entries (`mayCreate`, the list view's rule; a translator only picks), never on the
  Published tab. It opens the target's create form (`CreateScreen` with `embedded`, in
  `RelatedCreateDialog`) in the source entry's locale, its title filled with the search text. Save
  there creates the entry at once (`create_entry`, a draft); the picker then gets it as a picked
  one, staged until the outer Save. Cancel creates nothing, and asks first when something was
  typed. Not saving the outer form leaves the new entry unlinked, as in Strapi.
- `RelationPicker`: Ark UI Combobox, placeholder "Add a relation".
  Options from `target_entity`: `where({ locale: entry.locale (none for logo), is_list_row:
  true, search_text: { like: q }, document_id: { not_in: shown } })`, sorted by `target_title`,
  `window(0, 20)` and further windows on scroll. Each option: title ("Untitled" when empty) and
  `StatusBadge` for D&P targets. "No relations available" / "Relations are loading". Picking
  adds a staged row at the end (to-one: replaces).
- `RelationList`: ordered rows, 5 visible then scrolling; drag and keyboard reorder through
  04's `useReorder(draft, listKey, keys, name, readOnly, onGrab)` in
  `components/edit/components.tsx` (pointer drag on the handle; Space or Enter, arrows, Escape;
  `aria-live` announcements), the same hook repeatable components and zones use. For an inverse
  list (category.articles, product.plans) the reorder writes `position_column` on the other
  entries' rows instead of `position`.
- `RelationItem`: drag handle (to-many), title as a button opening `RelatedEntryDialog`,
  `StatusBadge` (D&P targets), Remove (×, "Remove <title>").
- `RelatedEntryDialog` (Q4): the existing `EditView` form for (target type, document id,
  locale) inside an Ark Dialog, title "Edit a relation", its own Save and status, and
  "Open full page" (Strapi's "Go to entry"; ours opens the same route as the list). Closing with
  unsaved changes asks as the page guard does. Its Save is independent of the outer form's.
  Built (2026-12-24): `EditView`'s `ExistingEditor` with `embedded` (pages/EditView.tsx): the
  same form, tabs and Save; no Publish, locale switcher, side panels or route blocker (react-router
  keeps one blocker, so the dialog asks on close itself). ⌘S inside the dialog saves the dialog
  (`useEditShortcuts` scope). Read-only when `$actions` lacks `save_entry` or when opened from a
  Published tab ("Opened from the published version: read-only"). A title inside the dialog opens
  a nested dialog. A target with no version in the entry's locale says so instead of a form.
- `StatusBadge`: the list view's badge, reused.
- Gallery (`/gallery`, section "Relations"): each component with empty, loading, error, one
  item, 10 items, a long title, an untitled target, a to-one, read-only, a refused save message.

### Reading (`relations/useRelation.ts`)

| field | rows | names and badges |
|---|---|---|
| article.categories | `article.categories` sorted `position` | `category.name` on the link (no badge: categories have no D&P) |
| category.articles | `category.articles` sorted `article_position` | `article.title` on the link; badges from `articles.where({ document_id: [...], locale, is_list_row: true })` |
| product.plans / product.categories | `product.plans` / `.categories` sorted `product_position` | the plan / category records (`name`, plan `status`) |
| plan.product, category.product | the entry's `product_document_id` | `product.name` on the entry; badge from `products.where({ document_id, locale, is_list_row: true })` |
| component links | the source row's collection sorted `position` | `<target>.<title>` on the link; badges from the target entity |

At most two reads per relation field. The edit view's budget (`NOTES.md`): an article +1 read,
a product +2, a category +3, a page +1 per relation block.

### Staging and saving

- Storing side (article.categories, every component relation): the rows are a list in the
  entry's `ComponentDraft` (`listKey(parent, field)`), so Save, Discard, the unsaved-changes
  guard and ⌘S already cover them. A new link: `NewRow` with the target column and position; a
  removed one: a delete; a moved one: a position patch.
- To-one: `product_document_id` / `logo_document_id` is a field of the entry draft or the
  component row; Save sends it with the other fields.
- Inverse side (category.articles, product.plans, product.categories): on Save, after the entry
  itself, `create()` / `delete()` on `article_categories` (with the article **draft's** id as
  `article_id` and `article_position`) or `patch()` of each connected / removed plan or
  category draft (`product_document_id`, `product_position`); moved rows patch their position.
  These writes are judged on the other entries (Q1): a refused one shows its message under the
  field ("You may only change your own entries") and stays staged; the rest stay saved.
- The published version and people without the right (`$actions` without `save_entry`) see the
  field read-only: no picker, no drag, no Remove; titles still open the dialog (read-only there
  too when they may not edit the target).
- Before Publish: `count_draft_relations` and the dialog (`consistency.md`).

### Lists

- Article list: "Categories" = `categories_count`, shown as "3 categories" (a button) with a
  popover reading `article.categories` on open.
- Category list: "Product" = `product.name`; "Articles" = `articles_count`, same popover.
- Plan list: "Product" = `product.name`. Product list: nothing new (Strapi's layout).
- Not sortable (Strapi neither).
- Built (2026-12-24): `contentTypes.ts` columns with `sortable: false` and `count` (relation,
  sort, title and document columns of the link rows); each name in the popover opens its entry.
  A count of 0 shows "-". The names are read only while the popover is open.

## How it is checked

No scenario (reads and display). Components in `/gallery`; the wired field with `web_open` on an
article, a category, a plan, a product and a page with a pricing block; refusals by saving as
Ann (author) on Ed's entries; query counts per edit view against `NOTES.md`.

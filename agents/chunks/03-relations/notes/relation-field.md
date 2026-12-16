# The relation field in the web edit view, and relation columns in lists

Storage, keys and rules: `storage.md`. Scenarios: `tests/scenarios/relations.yaml`.

## What Vantage already does

- Reading the related entries: the model's has_many collection (`article.categories`,
  `product.plans`), live, sorted by the server; the target names come as dotted columns on the
  link (`category.name`) or as the target's own records (`product.plans` are plan records).
  Nothing to build.
- Picker options: the target's existing list entity (`products`, `categories`, …) with `where`
  on `locale`, `is_list_row`, `document_id not_in`, `like` on the title column, a `window()`.
  Same entity, filters and search the list view already uses. Nothing new on the server.
- Saving: link rows are `create()` / `patch()` / `delete()`; a to-one is a field of the entry's
  own draft (`$flash()`); refusals arrive with the hook's message and roll back. Nothing to build.
- Live: another editor's link changes reach the open field through the collection.
- Status: each content entity already serves `status` (draft / published / modified).

What is ours: the field component (picker, list, drag, badge), staging changes until Save, and
the related-entry dialog.

## What the user sees in Strapi

`/admin/content-manager/collection-types/api::article.article/<documentId>?plugins[i18n][locale]=en`,
field "Categories" (Strapi 5.66 source; the running LaunchPad Strapi wasn't opened, see the
questions):

- Label with the count, e.g. "Categories (3)".
- A combobox "Add or create a relation" (placeholder), searching the target's main field as you
  type, 10 options per page with more on scroll, each option with the target's status badge;
  "No relations available" when empty, "Relations are loading" while loading. A "Create a
  relation" button opens a dialog to create a new target entry (Strapi 5.x).
- For to-one fields (`ONE_WAY_RELATIONS`: oneToOne, manyToOne) picking replaces the current one;
  no drag handle.
- For to-many fields the list below shows 5 rows, then scrolls; "Load More" fetches the next 5
  from the server. Each row: drag handle ("Drag"), the target's main field as a link
  (opens the related-entry dialog), the status badge (D&P targets only: Draft, Published,
  Modified), and a Remove × ("Remove"). Keyboard reorder: Space to grab, arrows, Space to drop,
  Escape to cancel, with screen-reader announcements ("{item}, moved. New position in list:
  {position}.").
- Changes are staged in the form (`connect` / `disconnect` with positions) and saved with the
  entry's Save; the unsaved-changes guard covers them.
- The related-entry dialog: the target's edit form ("Edit a relation"), its own Save, and "Go to
  entry" to open the full page.
- The published version of an entry (Published tab) shows its relations read-only.
- Lists: the category list shows "Product" (the name) and "Articles" (a "3 articles" button with
  a popover of names); the article list shows "Categories" the same way (Strapi list layouts in
  `strapi_core_store_settings`).

## What the original's code does

- `content-manager/admin/src/pages/EditView/components/FormInputs/Relations/Relations.tsx`:
  `RelationsField` (server list + staged connect/disconnect merged, `RELATIONS_TO_DISPLAY = 5`),
  `RelationsInput` (combobox, `idsToOmit` / `idsToInclude` so staged items are excluded or
  offered again), `RelationsList` (drag and drop, positions sent as `{ before | after | start |
  end }`), `ListItem` (drag, label, `DocumentStatus`, Remove).
- `RelationModal.tsx`: the dialog with the target's form, "Go to entry".
- Server: `controllers/relations.ts` `findAvailable` / `findExisting` (`storage.md`).

## Anti-patterns, and what we do instead

- Paging a list of a handful of entries 5 at a time with "Load More", and diffing staged changes
  against pages that may not be loaded yet. Ours: the field loads the whole list (LaunchPad's
  longest is 6; Q6) and scrolls after 5 rows.
- Positions as relative `{ before: <documentId> }` instructions the server turns into fractions.
  Ours: the field knows the final order and writes integer positions for the rows that moved.

## Our design (names binding)

### Components (`web/admin/src/components/edit/relations/`)

- `RelationField`: one per relation field in the layout (replaces the "Relations arrive with
  chunk 03" placeholder in `fields.tsx`). Props: the field from `describe_fields` (`name`,
  `label`, `to_many`, `target`), the entry (type, document id, locale, the draft row), and
  `readOnly` (the published version, and people who may not change it). Renders the label with
  the count, `RelationPicker`, and `RelationList` (to-many) or the single chosen row (to-one).
- `RelationPicker`: Ark UI Combobox. Options from the target entity:
  `where({ locale, is_list_row: true, <title column>: { like: q }, document_id: { not_in:
  shown } })`, sorted by the title column, read as a `window(0, 20)` and further windows on
  scroll. Each option: title (or "Untitled") and `StatusBadge`. Empty: "No relations available".
  Picking adds a staged row (to-one: replaces).
- `RelationList`: the ordered rows, 5 visible then scrolling; drag with a handle and keyboard
  reorder (Space, arrows, Escape) with `aria-live` announcements in Strapi's words.
- `RelationItem`: drag handle (to-many only), the title as a button opening
  `RelatedEntryDialog`, `StatusBadge` for D&P targets, Remove (×).
- `RelatedEntryDialog`: the existing edit form for (target type, document id, locale) in an Ark
  Dialog, its own Save, "Open full page" (Strapi's "Go to entry"). Q4.
- `StatusBadge`: reuse the list view's badge.
- Gallery (`/gallery`): each component with empty, loading, error, one item, 6 items, a long
  title, an untitled target, a to-one, read-only.

### Reading (one hook, `useRelation(entry, field)` in `relations/useRelation.ts`)

| field | rows | names and badges |
|---|---|---|
| article.categories | `article.categories` sorted `category_position` | `category.name` on the link (no badge: categories have no D&P) |
| category.articles | `category.articles` sorted `article_position` | `article.title` on the link; badge from `db.articles.where({ document_id: [the links' article.document_id], locale, is_list_row: true })` |
| product.plans | `product.plans` sorted `product_position` | the plan records (`name`, `status`) |
| product.categories | `product.categories` sorted `product_position` | the category records (`name`) |
| plan.product, category.product | the entry's `product_document_id` | `db.products.where({ document_id, locale, is_list_row: true })` (name, status) |

At most two collections per relation field; budgets in `NOTES.md` apply (an article edit view
adds 1 read, a product 2, a category 3).

### Staging and saving

- Changes stay in the form until Save, like Strapi; the unsaved-changes guard and ⌘S include
  them. Discard reverts them.
- Save sends, in one tick (one `batch`, not a transaction): the entry draft's `$flash()` (a
  to-one is `product_document_id` on the draft itself), then for to-many: `create()` per
  connected row (`article_categories.create({ article_id, category_document_id,
  category_position })` from the article side; `{ article_id, category_document_id,
  article_position }` from the category side), `delete()` per removed row, `patch()` of
  positions for rows whose position changed. For `product.plans` / `product.categories`:
  `patch()` of each connected plan/category's `product_document_id` (+ position), `patch(...,
  { product_document_id: null })` for removed ones, `patch({ product_position })` for moved ones.
- A refused write shows its message in the field (and the toast), the field keeps the staged
  state so the person can fix and save again; writes that landed stay (not a transaction).
- The published version and people without the right see the field read-only (no picker, no
  drag, no Remove).

### Lists

- Article list: "Categories" column = `categories_count`, shown as "3 categories" (button) with a
  popover reading `article.categories` on open.
- Category list: "Product" = `product.name`; "Articles" = `articles_count` with the same popover.
- These columns come from Strapi's list layouts; they are not sortable (Strapi neither).

## How it is checked

No scenario (reads and display). Components in `/gallery`; the wired field with `web_open` on
an article, a category, a plan and a product; refusals by saving as Ann (author) on Ed's entries;
query counts per edit view against `NOTES.md`.

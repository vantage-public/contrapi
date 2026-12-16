# List view: the Content Manager's menu and lists

Screenshots (git-ignored): `../shots/01-articles-list.png` (list with image, relation, locale and
status columns), `02-articles-filter-operators.png` (the filter popover),
`03-testimonials-fr-empty.png` (empty state), `04-global-single-type.png` (a single type opens
straight into its edit view). Window 1050 × 1000.

## What the user sees

### Shell and left menu

- A top bar with three icons (Home, Content Manager, Media Library) and the account menu (☰).
  Only Content Manager belongs to this chunk; Media Library is chunk 08; Home is "Around the
  request".
- The Content Manager side panel: heading **Content Manager**, a **Search** box that narrows the
  menu to types whose display name contains the text, then two groups with a count badge:
  - **COLLECTION TYPES 10**: Articles, Categories, FAQ, Logos, Pages, Plans, Products,
    Redirection, Testimonials, User (alphabetical by display name).
  - **SINGLE TYPES 3**: /blog, /products, Global.
  - `User` is the users-permissions end-user type: not ours ("Around the request"), so our menu
    has 9 collection types.
- The current type is highlighted. Every link carries the current locale
  (`?plugins[i18n][locale]=en`), so switching type keeps the language.

### A collection type's list

URL `/admin/content-manager/collection-types/api::article.article?page=1&pageSize=10&sort=title:ASC&plugins[i18n][locale]=en`
(page, page size, sort, filters, search and locale all live in the URL; a reload or a shared
link restores the view).

From top to bottom:

1. **← Back** (disabled on a fresh list), the **type's display name** as the heading, a help
   icon (link to Strapi docs, not ours), and **+ Create new entry** (opens the create form,
   chunk 02).
2. Subtitle **"3 entries found"** (`0 entries`, `1 entry`, `N entries`): the total for the current
   locale, search and filters.
3. Action bar: a **search** icon button that expands into a text box (searches as you type,
   `_q=`), **Filters** (popover), the applied filters as removable chips; on the right the
   **locale picker** ("English (en)", "French (fr)"; only on localized types) and **View
   settings** (gear: tick which columns show, reset, and a link to "Configure the view").
4. The table: a select-all checkbox, the configured columns, then for localized types
   **Available in** ("English (en) (default), French (fr)", a button opening the list of locales
   with each one's status), for draft & publish types **Status** (badge: Draft, Published,
   Modified), and a **⋯ Row actions** button. Header labels are the raw field names in capitals
   (`TITLE`, `CREATEDAT`, `SUB_HEADING`) unless someone relabelled them.
5. Pagination under the table: page-size picker (10, 20, 50, 100; hidden when the total is 10 or
   less) and page links (hidden when there is one page). No type in the seed has more than 10
   entries per locale, so none shows it today.

Cells:
- The first column holding a value is the link to the entry (underlined); the whole row is
  clickable too and opens the edit view (chunk 02).
- To-many relations show `N items` with a dropdown of the related titles; to-one relations show
  the related entry's main field (`category.product` shows the product name); empty is `-`.
- Media show a round thumbnail. Components show the component's main field.
- Dates in the long form "Friday, September 13, 2024 at 1:14 PM".

Status (`content-manager/server/src/services/document-metadata.ts:getStatus`), computed per
document and locale from its draft and published rows:
- **Draft**: no published row.
- **Published**: a published row whose `updated_at` is the same as or later than the draft's.
- **Modified**: the draft's `updated_at` is later than the published row's.
The list always shows the **draft row** of each document in the chosen locale (its values are
what the cells show). Types without draft & publish have no Status column and show their only row.

### Search

`_q` matches with `LIKE %q%` (case-insensitive in SQLite for ASCII) against `id` and every
string-like scalar column (string, text, uid, also `document_id` and `locale`), plus integer
columns when the text is a number (`database/src/query/helpers/search.ts:applySearch`). Not
relations, components or the blocks column.

### Filters

Popover with **Select field** → **Select filter** (operator) → value → **Add filter**. Fields: every
scalar field plus `createdAt`, `updatedAt`, `createdBy`, `updatedBy`, `documentId`, `id`,
`Status`, and relations (by the related main field). Operators for text: is, is not, is null, is
not null, is / is not (case insensitive), contains, contains (case insensitive), does not contain
(+ case insensitive), starts with (+ ci), ends with (+ ci). Numbers and dates get is, is not,
greater/less than (or equal), is null, is not null; booleans is/is not. Each applied filter is a
chip; several are ANDed.

### Sort

Clicking a sortable header toggles ASC/DESC (arrow next to the label). Sortable: scalar columns
and to-one relations (by their main field). Not sortable: to-many relations, media, components,
"Available in". Default per type (from the stored list configuration):

| type | default list columns (in order) | default sort | page size |
|---|---|---|---|
| article | title, image, categories | title ASC | 10 |
| category | name, product, articles | name ASC | 10 |
| faq | question, answer | question ASC | 10 |
| logo | image, company | company ASC | 10 |
| page | slug | slug ASC | 10 |
| plan | id, name, price, perks | name ASC | 10 |
| product | id, name, price, description | name ASC | 10 |
| redirection | id, source, destination, createdAt | source ASC | 10 |
| testimonial | id, createdAt, text, user | text ASC | 10 |
| global (single) | id, navbar, createdAt, updatedAt | id ASC | 10 |
| blog_page (single) | id, heading, sub_heading, createdAt | heading ASC | 10 |
| product_page (single) | id, heading, sub_heading, createdAt | heading ASC | 10 |

(+ Available in on localized types, + Status on draft & publish types.) The single types' list
settings are never used: single types have no list.

### Row actions (⋯)

Edit · Open in new tab · Duplicate · **Delete entry (English (en))** · **Delete entry (all
locales)**. A non-localized type has a single "Delete entry". Delete asks for confirmation
first. Duplicate opens a create form prefilled from the entry (chunk 02; it is a copy, not a
save). The row actions are the same for draft and published entries.

### Bulk actions

Ticking rows replaces the action bar with **"1 entry selected"** and buttons: **Publish** and
**Unpublish** (draft & publish types only; chunk 06) and **Delete** (with confirmation; deletes
the selected documents in the current locale).

### Empty state

When the locale, search or filters leave nothing: a white card with a document illustration,
**"No content found"** and a secondary **+ Create new entry** button (shot 03: French
testimonials). The subtitle says "0 entries found".

### Single types

Clicking /blog, /products or Global in the menu opens the **edit view** of that one document
directly (`/content-manager/single-types/api::global.global?plugins[i18n][locale]=en`): heading
with the type name, the status badge, the locale picker, Draft / Published tabs (draft & publish
types), the form, and Save / Publish at the bottom. If the document doesn't exist in that locale
the form is empty and saving creates it. The form itself is chunk 02.

## What Vantage already does

- **Sign-in**: `session:` with the stock sign-in screen and an `auth: session` API
  (`vantage-actions/references/sign-in.md`). Nothing to build beyond the person table.
- **Desktop admin lists**: a `binder` page per table gives the list, header sort,
  `default_sort`, quicksearch over `searchable` columns, the filter funnel (`filter:`), Add,
  Details form, Delete with confirmation, a row count. Nothing to build; one page per table and a
  menu with two groups.
- **Web reads**: an API entity per table (`kind: ws`) with `columns`, `filter` (operators `eq ne
  gt gte lt lte in not_in like`), `sortable`, `default_sort`; the client reads one window (page)
  at a time with the server's total, sorted and filtered on the server
  (`vantage-client`, "window").
- **Live updates** (our accepted addition): on SQLite the API sends every write made through
  this API, its actions or the desktop app to every open collection at once
  (`vantage-api/references/api-yaml.md`, "Live updates without `refresh`"). Nothing to build on
  the server; the list just follows its collection. Writes made outside Vantage (the `sqlite3`
  CLI) don't arrive: none are planned.
- **Computed status and locales**: relation expressions on the table itself
  (`table.ref(..).where(..).max(..)`, `join_concat`) render as SQL subqueries on SQLite and sort
  and filter like stored columns (`vantage-queries/references/columns.md`, "Relation expressions").
- **Delete with confirmation**, refusal messages: built in.

## Our design

### Tables (from `content-model.md`) and the list columns they add

On each of the 12 tables, two self-relations and computed columns, so one query reads a page of
the list with its status and locales (no query per row):

- `references.versions`: has_many to the same table by `keys: { document_id: document_id,
  locale: locale }` (on logo and redirection, whose locale is NULL: `foreign_key: document_id`).
- `references.translations`: has_many to the same table by `foreign_key: document_id`.
- `status` (string, D&P types only): `draft` | `published` | `modified` as defined above, computed
  on the draft row from the `versions` published row's `updated_at`. Labels Draft / Published /
  Modified; colours as Strapi: Draft = secondary (blue-grey), Published = success (green),
  Modified = alternative (purple).
- `locales` (string, localized types only): the locales the document exists in, as `en,fr`,
  default locale first (`join_concat` over `translations`, drafts only on D&P types).
- `search_text` (string, never shown): the searchable columns joined, so one `like` filter does
  Strapi's OR search. Only needed for the web API (the binder searches by itself).
- `is_list_row` (bool) or a `published_at` null filter: the row the list shows: the draft row on
  D&P types, every row on the others. The implementer confirms with `run_data_script` which of the
  two works with the API's `where`; both are fine.

The implementer proves each with `run_data_script` against the seed counts: article `en` lists
3 rows, statuses Draft (5 Reasons), Published (Case Study), Published (Not a Guide); testimonials
`fr` lists 0.

### Desktop (admin)

- Menu `menu/left.yaml`: group **Collection types** (Articles, Categories, FAQ, Logos, Pages,
  Plans, Products, Redirection, Testimonials) and group **Single types** (/blog, /products,
  Global), Strapi's display names and order.
- One `binder` page per table, key = table key + `s` where Strapi pluralises (`page/articles.yaml`
  … the implementer's naming), showing every row (all locales and statuses) with columns
  `<title column>`, the type's other scalar columns, `locale`, `status`, `published_at`,
  `updated_at`; `default_sort` as the table above; `filter: [locale, status]`. This is the admin's
  data view, not the editors' screen.

### Web (editors): `web/<api>/`, Ark UI, Strapi look

API: one `ws` API with `auth: session`, one entity per table, named like Strapi's plural API
names (`articles`, `categories`, `faqs`, `logos`, `pages`, `plans`, `products`, `redirections`,
`testimonials`, `blog-page`, `product-page`, `global`) so chunk 10 can reuse them. Columns: the
type's scalar columns + `document_id`, `locale`, `published_at`, `status`, `locales`,
`created_at`, `updated_at`; `filter` on every scalar column + `locale`, `search_text`, `status`,
`is_list_row`, `document_id`; `sortable` on the scalar columns, `created_at`, `updated_at`.

Routes (Strapi's shape without `api::`): `/content-manager/collection-types/:type` and
`/content-manager/single-types/:type`, query `locale`, `page`, `pageSize`, `sort=title:asc`, `q`,
`filters` (JSON), so reload and shared links keep the view.

Screen `ContentManagerLayout`: the left panel (`TypeMenu`: search box, two groups with counts,
current type highlighted, links keep `locale`) and the main area.

Screen `ListView` for a collection type, from top: heading (display name) + **Create new
entry** (button; target screen is chunk 02, until then it is disabled with a tooltip "Coming
next"), subtitle "N entries found", action bar (`SearchBox` always open, not behind an icon;
**Filters** popover + chips; `LocalePicker` on localized types; column-visibility menu saved in
local storage), the table, `Pagination` (10, 20, 50, 100; default 10).

Table columns per type (ours; see anti-patterns): the title column first (the link), then the
type's other default list columns from the table above **without `id`**, then **Available in**
(locale chips `EN` `FR`, default first, full names on hover), **Status** badge, **Updated**
(relative, "3 days ago", full date on hover), ⋯. Columns that are relations, media or components
(image, categories, product, articles, perks, user, navbar) appear in their chunks (03, 04, 08);
until then they are left out, not shown empty.

Header labels: human labels from the field names (`Title`, `Sub heading`, `Created`, `Updated`)
instead of raw names. (Question Q1.)

Row: click anywhere opens the entry (chunk 02 target; until then the row opens a read-only
`EntryPreview` drawer with the scalar fields). ⋯ menu: Edit, Open in new tab, Duplicate, Delete
entry (this locale), Delete entry (all locales). In chunk 01 only **Delete** works (an action per
type or one generic action that deletes all rows of a document in one locale, or in all
locales, in one transaction; both rows, draft and published). Edit, Open in new tab and Duplicate
arrive with chunk 02.

Bulk: row checkboxes and select-all on the page; "N entries selected" with **Delete** (all
selected documents in the current locale, one confirmation); Publish / Unpublish appear in 06.

Empty state: Strapi's card ("No content found" + Create new entry), and when a search or filter
is on, "No entries match" with a **Clear filters** link (ours).

Single types: the menu entry opens `SingleTypeView`: the one document in the chosen locale. In
chunk 01, read-only (title, status badge, locale picker, the scalar fields); the form is
chunk 02. If the locale has no row: "No /blog in French yet" (creation in 07).

Live updates: the list follows its collection; a row someone else changes updates in place, a new
one appears, a deleted one goes. While the user has rows ticked, the ticks stay on rows that
remain.

⌘K palette (ours, accepted): `CommandPalette`, opened with ⌘K / Ctrl+K anywhere: type to find a
content type (by display name) or an entry (by its title column, across the 12 types, current
locale, at most 5 per type, one `like` read per type); Enter opens it; Esc closes. Recent
choices on top when empty.

Look: Strapi's light admin: white side panel, light grey page (#f6f6f9), indigo primary
(#4945ff) for the main button and the active menu item, white rounded cards with a soft shadow,
uppercase small header labels in grey, 40 px rows. Final styling is decided with the user at
the first screen (README: "Styling decided at the first screen").

## Anti-patterns seen and what we do instead

- **The database row id shown as the first column and used as the link** (plan, product,
  redirection, testimonial; plan's main field is `id`). It differs between an entry's draft and
  published row, so it means nothing to an editor. → Hide `id`; the title column is the link.
- **Raw field names as headers** (`CREATEDAT`, `SUB_HEADING`). → Human labels (Q1).
- **Status column pushed off-screen** at 1050 px by the long "English (en) (default), French
  (fr)" text; it needs horizontal scrolling. → Short locale chips; status before the date.
- **Long date format** ("Friday, September 13, 2024 at 1:14 PM") taking a wide column. →
  Relative date with the full one on hover.
- **Search hidden behind an icon**. → An always-visible search box (minor; Q1 covers it).
- **The list doesn't follow other people's changes** until reload. → Live updates.
- **`id` and `documentId` offered as filters** (internal identifiers). → Left out of the filter
  field list.
- **List configuration stored for single types**, never used. → None.

## How it is checked

Reads and display only: no scenario test (the skill's rule: reads and display are not
scenarios). Checked by `run_data_script` counts per type, locale and status against
`content-model.md`, by opening each desktop page (`ui_navigate`, `ui_tree`), and on the web with
the browser on the same lists as the original (article `en`, testimonial `fr` empty, category
`en` 9 rows, global as a single type). The bulk and row Delete are checked by deleting a test
entry in ours and reading that no row of that document and locale is left.

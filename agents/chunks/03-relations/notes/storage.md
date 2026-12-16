# Relations: how they are stored and read

Covers the six relation fields of LaunchPad's content types, their tables, keys, hooks, the API
entities and the desktop. The web field is `relation-field.md`; deleting, duplicating, publishing
and locales are `consistency.md`. Scenarios: `tests/scenarios/relations.yaml`.

## What Vantage already does

- Following a relation both ways: `references:` (column has_one, top-level has_many with
  `foreign_key:` or `keys:`). Nothing to build; we only declare them.
- Desktop: one read-only binder tab per relation and an "Open <relation>" row-menu entry on every
  content page; a column-level has_one is a searchable dropdown in the Details form. Nothing to
  build.
- Names of the other side in grids and API records: dotted columns (`category.name`) through a
  has_one. Nothing to build.
- Counts for list columns: `rollup: { relation, op: count }`. Nothing to build.
- Web: a has_many is a `LazyCollection` on the model (`article.categories`), live, narrowed and
  sorted by the server; writes are `create()` / `patch()` / `delete()` / a draft's `$flash()`,
  optimistic, rolled back with the hook's message. Nothing to build beyond the field itself.
- Rules on every write path (web, desktop, actions, scripts): table hooks. We write the rules.
- Link tables: `vantage-queries/references/link-tables.md` (pairs, unlink by deleting the row).

## Which relations exist (LaunchPad `schema.json`, content types only)

| field | Strapi | other side | edit-view label (Strapi `mainField` of the target) |
|---|---|---|---|
| `article.categories` | manyToMany → category, owning (`inversedBy: articles`) | `category.articles` | Categories (name) |
| `category.articles` | manyToMany → article, inverse (`mappedBy: categories`) | `article.categories` | Articles (title) |
| `category.product` | manyToOne → product, owning (`inversedBy: categories`) | `product.categories` | Product (name) |
| `plan.product` | manyToOne → product, owning (`inversedBy: plans`) | `product.plans` | Product (name) |
| `product.plans` | oneToMany → plan, inverse (`mappedBy: product`) | `plan.product` | Plans (name) |
| `product.categories` | oneToMany → category, inverse (`mappedBy: product`) | `category.product` | Categories (name) |

Relations from components (chunk 04, listed only, storage not specced here):
`cards.social-media-card.logos` (oneToMany → logo), `dynamic-zone.brands.logos` (→ logo),
`dynamic-zone.faq.faqs` (→ faq), `dynamic-zone.pricing.plans` (→ plan),
`dynamic-zone.related-articles.articles` (→ article), `dynamic-zone.related-products.products`
(→ product), `dynamic-zone.testimonials.testimonials` (→ testimonial), `global.navbar.logo` and
`global.footer.logo` (oneToOne → logo). All one-way. Chunk 04 reuses this note's key scheme
(`relation_key`, below): the component row is the source, its locale and version are its
parent's.

## What the original stores (reference Postgres)

- Every relation is a link table `<a>_<b>_lnk` between **row ids**, never a column, also for
  many-to-one: `articles_categories_lnk(article_id, category_id, category_ord, article_ord)`,
  `plans_product_lnk(plan_id, product_id, plan_ord)`,
  `categories_product_lnk(category_id, product_id, category_ord)`. `*_ord` are doubles: the
  position of the row in the list on the side named by the column (`category_ord` = order in
  `article.categories`, `article_ord` = order in `category.articles`). UNIQUE on the id pair, FKs
  `ON DELETE CASCADE` to both rows.
- Which rows link (`refs/strapi/packages/core/core/src/services/document-service/transform/relations/utils/dp.ts:getRelationTargetStatus`,
  `utils/i18n.ts:getRelationTargetLocale`):
  - both sides localized → same locale; target not localized → its only row;
  - both sides draft & publish → draft ↔ draft, published ↔ published (16 plan links: all
    match, checked);
  - target without D&P → its only row (article draft and published rows both link the same
    category row, checked);
  - source without D&P, target with D&P → **both** target rows: each category row links the
    product's draft and its published row (12 categories × 2 = the 24 links, checked).
- The seed has **8 cross-locale links**: French article rows linked to English category rows
  (`articles_categories_lnk` ids 2, 7, 8, 9, 10, 11, 12, 15), each also linked to the French row
  of the same category document. So the French article lists "content" and "contenu", one
  category twice. An import artefact; Strapi's own UI can't make it.
- The admin reads (`content-manager/server/src/controllers/relations.ts`): `findExisting` reads
  the target rows of the source's status (a source without D&P reads the target's drafts,
  "some targets might not have a published version yet"); `findAvailable` (the picker) lists
  target rows of the same locale and the draft status, minus those already linked, searching the
  main field with `$containsi`, sorted by it, 10 per page; `addStatusToRelations` gives each
  related row Draft / Published / Modified by looking at the other status's row.
- On publish Strapi **deletes the published row and inserts a new one** (new id), so every link
  to it cascades away; `utils/bidirectional-relations.ts` (407 lines) captures the inverse-side
  order before and restores it after.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| Links between row ids; publishing gives the published row a new id, cascades its links away and restores the order afterwards (`bidirectional-relations.ts`) | A relation stores the target's `document_id` (decision 2026-12-16). Publishing updates the published row in place (chunk 06); nothing pointing at it moves |
| A link table for many-to-one (`plans_product_lnk`, `categories_product_lnk`) | A column on the many side (`plan.product_document_id`), a plain Vantage reference |
| Two link rows from a non-D&P category to the product's draft and published rows | One value; each read picks the version it needs |
| Cross-locale links, the same category listed twice in one entry | The target is a document, read in the entry's locale; UNIQUE (article row, category document). The 8 seed duplicates are dropped |
| Fractional `double` order columns, 0- and 1-based mixed, server-computed from `{ before, after, start, end }` | Integer positions 1..n per list; a reorder rewrites the moved items' positions (lists are short) |

## The key scheme (how we get around single-key relations)

A read must pick the target row by **document, locale and version**. Vantage relations join on
one column (`foreign_key:`, or `keys:` with one pair); `keys:` with several pairs fails in
relation expressions (FEEDBACK.md, "A relation expression can't join on more than one key"),
and `published_at IS NULL` isn't a column to join on anyway. So both sides carry the three
parts **folded into one text column**, set by hooks (never by clients, never by Postgres
generated columns, which scenario tests can't compute):

- every content row (all 12 tables):
  - `entry_key` = `<document_id>:<locale or ''>:<draft|published>` (its own version; rows of a
    type without D&P are `published`), UNIQUE;
  - `draft_key` = `<document_id>:<locale or ''>:draft`, the same on both versions of a
    document-locale;
- every source of a relation stores the target's `document_id` (the value people choose) and a
  derived target key, `relation_key(source type, target type, target document, source locale,
  source published?)`:
  - target without D&P → `:published` (its only row);
  - both with D&P → the source's own version;
  - source without D&P, target with D&P → `:draft` (what Strapi's admin reads).
  The locale part is the source's locale when the target is localized, `''` otherwise.

Each relation then joins on one column:

| relation | child column | parent column | gives |
|---|---|---|---|
| `article_category.category` (has_one) | `category_key` | `category.entry_key` | the category row in the link's locale |
| `article.categories` (has_many) | `article_category.article_id` | `article.id` | that row's links (draft and published rows each have their own) |
| `category.articles` (has_many) | `article_category.category_list_key` | `category.draft_key` | links from the **draft** articles in that locale |
| `plan.product` (has_one) | `plan.product_key` | `product.entry_key` | product in the plan's locale and version |
| `product.plans` (has_many) | `plan.product_key` | `product.entry_key` | plans of the same locale and version |
| `category.product` (has_one) | `category.product_key` | `product.entry_key` | product draft in the category's locale |
| `product.categories` (has_many) | `category.product_key` | `product.draft_key` | the same categories from both versions of the product, as Strapi links both |

`category_list_key` = `<category document>:<locale>:<the article row's version>`, so draft-article
links match `category.draft_key` and published-article links match `category.entry_key` (the
published read chunk 10 will need: `published_articles: { keys: { category_list_key: entry_key } }`).

Side benefit: `draft_key` is "same document, same locale" as one column, so the `status`,
`published_version_at` expressions of chunk 02 can join `keys: { draft_key: draft_key }` instead
of the `locale IS NOT DISTINCT FROM "article"."locale"` workaround in FEEDBACK.md. Optional,
at the implementer's choice.

## Our design

### Schema (Postgres, `tests/schema.sql`)

```sql
-- every content table
ALTER TABLE <t> ADD COLUMN entry_key text, ADD COLUMN draft_key text;
CREATE UNIQUE INDEX <t>_entry_key ON <t>(entry_key);
CREATE INDEX <t>_draft_key ON <t>(draft_key);

-- to-one, stored on the many side
ALTER TABLE plan ADD COLUMN product_document_id text, ADD COLUMN product_position integer,
                 ADD COLUMN product_key text;
CREATE INDEX plan_product_key ON plan(product_key, product_position);
ALTER TABLE category ADD COLUMN product_document_id text, ADD COLUMN product_position integer,
                     ADD COLUMN product_key text;
CREATE INDEX category_product_key ON category(product_key, product_position);

-- many-to-many, ordered on both sides
CREATE TABLE article_category (
  id text PRIMARY KEY DEFAULT 'lnk_' || replace(gen_random_uuid()::text, '-', ''),
  article_id integer NOT NULL REFERENCES article(id) ON DELETE CASCADE,
  category_document_id text NOT NULL,
  category_position integer NOT NULL,   -- order in article.categories
  article_position integer NOT NULL,    -- order in category.articles
  category_key text NOT NULL,
  category_list_key text NOT NULL,
  UNIQUE (article_id, category_document_id)
);
CREATE INDEX article_category_category_key ON article_category(category_key);
CREATE INDEX article_category_list ON article_category(category_list_key, article_position);
```

The id is text with a non-UUID default (FEEDBACK.md: a UUID-shaped string is bound as binary on
Postgres); a client `create()` sends a server-minted `article_category:<16 hex>`, which fits.
The source FK cascades as a safety net; actions still delete links themselves (scenario tests
don't run cascades). No FK on the document ids (a document id is not a unique key).

### Tables (`table/*.yaml`, names binding)

- All 12 content tables: columns `entry_key`, `draft_key` (`string`, label "Entry key" /
  "Draft key"), filled by `content::normalise` on every write from `document_id`, `locale`,
  `published_at`.
- `table/article_category.yaml` (title "Article category"):
  - `id` `{ type: string, flags: [id, auto] }`;
  - `article_id` int, `references: { table: article, kind: has_one, name: article }`,
    dotted `article.title`, `article.document_id`;
  - `category_document_id` string, label "Category";
  - `category_key` string, `references: { table: category, kind: has_one, name: category,
    foreign_key: entry_key }`, dotted `category.name`;
  - `category_list_key` string; `category_position`, `article_position` int;
  - `deny: { actions: [delete_all] }`; hooks below.
- `article`: `references: { categories: { table: article_category, kind: has_many,
  foreign_key: article_id } }`; column `categories_count` (`rollup: { relation: categories,
  op: count }`, label "Categories").
- `category`: `product_document_id` (label "Product"), `product_position`, `product_key` with
  `references: { table: product, kind: has_one, name: product, foreign_key: entry_key }`,
  dotted `product.name`; `references: { articles: { table: article_category, kind: has_many,
  keys: { category_list_key: draft_key } } }`; `articles_count` rollup.
- `plan`: `product_document_id`, `product_position`, `product_key` → has_one `product` as on
  category; dotted `product.name`.
- `product`: `references: { plans: { table: plan, kind: has_many, keys: { product_key:
  entry_key } }, categories: { table: category, kind: has_many, keys: { product_key:
  draft_key } } }`.
- Desktop dropdown for the to-one columns (optional, admin only): query tables
  `product_document` (one row per product document: `id` = `document_id`, `name` = the default
  locale's draft name, `flags: [title]`), and `product_document_id` on plan/category
  `references: { table: product_document, kind: has_one, name: product_document }`, so the
  Details form offers a searchable list of products and writes the document id.
- Desktop link admin: a plain binder page `page/article_category.yaml` (menu Content →
  Article categories) to add, edit and remove links; every write runs the hooks below.

### The relation catalogue (`lib/content.rhai`)

One list, as the field rules are. `content::fields(t)` gains entries of kind `relation`, which
`describe_fields` already sends to the web:

| type | name | label | `to_many` | `target` | stored as |
|---|---|---|---|---|---|
| article | categories | Categories | true | category | link `article_category` (owning) |
| category | articles | Articles | true | article | link `article_category` (other side) |
| category | product | Product | false | product | column `product_document_id` |
| plan | product | Product | false | product | column `product_document_id` |
| product | plans | Plans | true | plan | `plan.product_document_id` (other side) |
| product | categories | Categories | true | category | `category.product_document_id` (other side) |

Plus `size` (twelfths) and position in the layout per `contentTypes.ts` (already there as
placeholders). New helpers: `entry_key(type, record)`, `draft_key(type, record)`,
`relation_key(source_type, target_type, target_document_id, locale, source_published)`.
`check()` skips relation fields; `content_changed()` counts `product_document_id` but not
`*_position` or keys.

### Hooks (the rules; messages are binding, the scenarios match on them)

Content tables (`content::normalise` / `content::validate`, all 12):

- normalise: set `entry_key`, `draft_key`; for plan and category: `product_key` =
  `relation_key(...)` when `product_document_id` is set, else `product_key` and
  `product_position` = `()`.
- before_insert / before_patch (plan, category): when `product_key` changed and no
  `product_position` was given, `product_position` = the largest position in that list + 1.
- validate, when `product_document_id` changed and is set (the hook passes `table("product")`):
  - no product row with that document id → `The chosen entry isn't a product`;
  - none in the row's locale → `The chosen product has no <Locale> version`.
- Who may change (extends chunk 02's "You may only change your own entries"):
  - a patch that changes only `product_position`: judged on the **list's owner**, the product's
    draft row (`may_change` on it), and it doesn't move `updated_at`;
  - a patch that clears `product_document_id` whose product no longer has a row in the locale
    (the delete cleanup): allowed to anyone who may delete that product;
  - anything else: the row's owner, as now.

`article_category` (new hooks; reads in `before_insert` and `validate`):

- before_insert: read the article row (`table("article").get(article_id)`); none →
  `The entry no longer exists`. Set `category_key` = `relation_key("article", "category", doc,
  article.locale, article.published_at != ())` and `category_list_key`; default
  `category_position` = last of that article row's links + 1, `article_position` = last of the
  `category_list_key` list + 1.
- before_patch: `article_id` or `category_document_id` changed → `A connection's entries can't
  change; remove it and add another`.
- validate (insert and patch):
  - article row published (`published_at != ()`) → `The published version can't be edited;
    edit the draft and publish it` (chunk 06's publish needs a way through: `consistency.md`);
  - no category row with that document → `The chosen entry isn't a category`; none in the
    article's locale → `The chosen category has no <Locale> version`;
  - on insert, the pair exists → `This category is already connected` (the UNIQUE index backs it);
  - `may_change` on the article row **or** on the category's row in that locale, else
    `You may only change your own entries` (Q1).
- before_delete: the same published and owner checks.

### API (`api/admin.yaml`)

- `articles`: columns += `entry_key`, `draft_key`, `categories_count`; filter += `entry_key`,
  `draft_key`. Same two keys on every content entity (has_many traversal by `keys:` uses them).
- `article_categories` (new, `observe: article_category`): columns `[article_id,
  category_document_id, category_position, article_position, category_key, category_list_key,
  category.name, article.title, article.document_id]`; filter `[article_id, category_key,
  category_list_key, category_document_id]`; `writable: [article_id, category_document_id,
  category_position, article_position]`; no `deny` (the hooks guard each write);
  default_sort `category_position`.
- `plans`: columns += `product_document_id`, `product_position`, `product_key`, `product.name`;
  filter += `product_key`, `product_document_id`; writable += `product_document_id`,
  `product_position`.
- `categories`: the same, plus `articles_count`.
- `products`: nothing new to write.

The generated client then has `Articles.categories`, `Categories.articles`, `Products.plans`,
`Products.categories` collections and `Plans.product` / `Categories.product` references.

## How it is checked

- Reads (each relation on the seed, both versions): `run_data_script`, e.g.
  `table("product").where("id", <Booster en draft>).ref("plans").list()`, and `preview_query` on
  the has_many with `keys:` and the has_one with `foreign_key: entry_key` to see one join column
  each. A has_one on a non-id `foreign_key` and a has_many on a one-pair `keys:` are the two
  things to confirm first; if either fails, stop and report (don't fall back to `sql::expr`).
- The writes and refusals: `tests/scenarios/relations.yaml`.
- Over the API: a client `create()` on `article_categories` through `articles.categories`
  (first thing to check: the server-minted text id lands in the text `id`).
- Desktop: open Article, Category, Plan, Product pages; each shows its relation tabs with names.

## Seed

`../seed/` (exported from the reference Postgres, our column names):

- `article_category.json`: 36 links (44 minus the 8 cross-locale duplicates), with `id`
  `lnk_ac_<Strapi link id>`, the article **row id** (chunk 01 kept Strapi's row ids), the
  category document id, positions renumbered 1..n per list in Strapi's order, and both keys.
- `plan.product.json`: for each of the 16 plan rows (by `id`): `product_document_id`,
  `product_position`, `product_key`. Every plan row has a product, same locale and version.
- `category.product.json`: for the 12 category rows that have a product (by `id`): the same three
  values, `product_key` pointing at the product's draft, positions from the draft's list.
- `entry_key` / `draft_key` of the content rows: not exported; `tests/make_seed.py` computes
  them with the formula above when it writes `seed.sql`.

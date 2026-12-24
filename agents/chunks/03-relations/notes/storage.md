# Relations: how they are stored and read (Vantage 1.21 multi-key relations)

Re-specced 2026-12-22 on Vantage 1.21.6. Replaces the paused 2026-12-16 design: its folded
`entry_key` / `draft_key` / `*_key` columns were rejected by the user and are **not** used.
Covers the six content relations, the keys each one joins on, the link table, the hooks, the
API and the desktop. Component and block relations: `component-relations.md`. The web field:
`relation-field.md`. Publish, discard, restore, release, translations, delete, duplicate,
history: `consistency.md`. Strapi's `populate` for chunk 10: `populate.md`. Scenarios:
`../scenarios/relations.yaml` (parked here, not in `tests/`).

## What Vantage already does

- Relations on several keys (1.21): `keys: { <target column>: <this table's column>, … }` on a
  has_one or a has_many, used the same way by dotted columns (`product.name`), `rollup:`
  counts, relation expressions (`table.ref("plans").join_concat(...)`), `.ref()`, binder tabs,
  "Open <relation>", and the API's child collections. Verified below. Nothing to build.
- Desktop: one read-only binder tab per relation and an "Open <relation>" row-menu entry on every
  content page. Nothing to build.
- Web: a has_many is a live collection on the model (`article.categories`); writes are
  `create()` / `patch()` / `delete()` judged by the hooks and the editorial rule. Nothing to
  build beyond the field (`relation-field.md`).
- Rows of an entry's tree (chunks 04-06): `content::component_tree`, `copy_tree`, `delete_tree`,
  `snapshot_of`, `restore_snapshot`, `entry_tree_row` (status). **Links join that machinery as
  "link components"** (below), so publish, discard, duplicate, translate, restore, history and
  the Modified status carry them with no code of their own.
- Who may write which rows: the editorial rule on `datasource/contrapi.yaml`, keyed on the
  stamped `locale` and `created_by_id` (chunk 09). Link rows carry both stamps; nothing new.

## The key decision: how a read picks the version

A relation stores the target's `document_id` (decision 2026-12-16). A read picks the target row
by document, **locale** and **version**. Version is draft or published, and Strapi's rule
(`dp.ts:getRelationTargetStatus`) is:

| source | target | the target row read |
|---|---|---|
| draft & publish | draft & publish | the same version as the source row |
| no draft & publish (category, faq, logo) | draft & publish | the target's **draft** |
| any | no draft & publish | its only row (no version key) |

That is exactly what the existing `is_list_row` already means: **true on a draft row and on
every row of a type without draft & publish, false on a published row.** So `is_list_row` is the
version key on both sides: a draft reads drafts, a published row reads published rows, a
category (always `true`) reads drafts. Locale: same locale; a target without i18n (logo)
joins on the document only, so no key is ever NULL (a NULL key matches nothing in 1.21).

**Where the key comes from (2026-12-24, architect and Romans; trial:
`generated-key-trial.md`):**

| table | `is_list_row` |
|---|---|
| content types with draft & publish (article, global, page, plan, product, redirection, testimonial) | computed by Postgres: `GENERATED ALWAYS AS (published_at IS NULL) STORED` |
| content types without (blog_page, category, faq, logo, product_page) | computed by Postgres: `GENERATED ALWAYS AS (true) STORED` (a constant) |
| link tables (`article_category` and the seven component links) | a stored value copied from the owning entry row when the link is inserted (`component_before_insert`, with `locale` and `created_by_id`); never changed after |

The table YAML flags the computed ones `calculated`: nothing in the app writes them, the API
serves them read-only. No hook sets them and no CHECK holds them. A link has no `published_at`
of its own, so its key can't be computed from its own row; it is a stamp, like its `locale`.

### Experiments (2026-12-22, Vantage 1.21.6, reverted)

Temporary columns, a `zz_article_category` table and YAML edits on plan, product, category and
article; everything restored from `../experiments/1-21/*.orig` and dropped with
`../experiments/1-21/undo.sql` (the generated `web/admin/src/vantage.gen.ts` change went back
with it). Data: the seed's 16 plan→product, 12 category→product and 36 article→category links.

| # | what | result |
|---|---|---|
| E1 | `is_list_row` as it is today, an `expr:` column (`published_at IS NULL`), as the version key: `plan.zz_product` has_one `keys: { document_id: zz_product_document_id, locale: locale, is_list_row: is_list_row }` with dotted `zz_product.name` | **fails**: the dotted column renders `"product"."is_list_row" = "plan"."is_list_row"` (`preview_query`) and Postgres answers `column product.is_list_row does not exist`. An `expr:` column can't be a key in a correlated path (the skill says so too: "A key column must be an ordinary column"). |
| E2 | a **stored** boolean (`zz_is_list_row`, `NOT NULL`, `CHECK (zz_is_list_row = (published_at IS NULL))` on plan, product, article; `DEFAULT true CHECK (zz_is_list_row)` on category) as the version key | **works everywhere**: dotted `zz_product.name` right on all 16 plans (draft→draft product, published→published) and on all 12 categories (→ the product's draft; the 6 without a product read NULL); `rollup: count` over the 3-key `product.zz_plans` (2 on Booster's draft and published rows, 0 elsewhere); `join_concat` relation expression ("Pro Rocket,Starter Shuttle"); `.ref("zz_plans")` from the published product 14 → plans 5, 11 (published); `product.zz_categories` (2 keys, no version) gives the same count on both product versions. The CHECK refused `UPDATE plan SET zz_is_list_row = true WHERE id = 7` (a published row): the stored key can't drift. |
| E3 | `category.zz_articles` has_many to the link table with a **dotted child column** as a key (`article.zz_is_list_row: zz_is_list_row`) | **fails**: `column zz_article_category.article.zz_is_list_row does not exist` (the roll-up uses the dotted name as a column). |
| E4 | the link table with its own stored `locale` and `is_list_row` (copied from its article row) and `keys: { category_document_id: document_id, locale: locale, is_list_row: is_list_row }` | **works**: French "contenu" lists the 3 French article drafts; `zz_articles_count` right on all 18 categories; the link's has_one `category` (`keys: { document_id: category_document_id, locale: locale }`) names the category in the link's locale. |

Not re-tested here (already passed in the 1.21 upgrade, FEEDBACK.md): the API's `/v1/schema`
and `via` traversal over a two-key relation as the `admin` API. The implementer's first check
is the same over the three-key `product.plans` (`via`, and the client's `plan.product`).

### Stored `is_list_row` versus the alternatives

| option | verdict |
|---|---|
| `expr:` column `is_draft` / `is_list_row` | can't be a key (E1). Rejected. |
| A literal on one side (`is_draft: { value: true }`, for "the target's draft") | not in 1.21. Not needed: category's own `is_list_row` is the literal `true`. |
| Folded text keys (`entry_key`, …) | rejected by the user (drift, duplicated state, every relation tied to its target's shape). |
| Stored `is_list_row boolean NOT NULL`, set by `content::normalise`, held by a `CHECK` | The 2026-12-22 choice; **replaced 2026-12-24** by the computed column below. Never built. |
| **A column Postgres computes (`GENERATED ALWAYS AS (…) STORED`), flagged `calculated`** | **Chosen (2026-12-24).** One column on each of the 12 content tables, the same name and values the lists and the API already filter on (`where({ is_list_row: true })` keeps working). Postgres owns the value: no hook, no CHECK, no drift; a write to it is refused by Postgres. Known costs: inserting a row *through* a relation fails, because Vantage fills the key column (FEEDBACK.md; not needed here: linking is a patch of the storing row); scenario tests don't compute it, so fixtures carry it and inserting steps add the stand-in `db:` callback (`../../../../tests/scenarios/product-relations.yaml`). |

What the user rejected in the folded keys and why this differs: the folded key repeated three
columns as text, could drift silently, and changed meaning with the target's shape. Here the
key is one boolean that Postgres computes from `published_at`, the relation YAML states the
rule over ordinary columns, and turning draft & publish on for a type is one column change.

## The relations, their keys and where they are stored

Storing side ("owning" in Strapi): the side whose row holds the relation. The other side is a
read-only has_many over the same rows; writing from it writes the storing rows.

| field | kind | stored as | relation YAML (on the reading table) |
|---|---|---|---|
| `plan.product` | to-one | `plan.product_document_id` (+ `product_position`, its place in the product's list) | column has_one `product`, `keys: { document_id: product_document_id, locale: locale, is_list_row: is_list_row }` |
| `product.plans` | to-many | (the plans' column) | has_many `plans` → plan, `keys: { product_document_id: document_id, locale: locale, is_list_row: is_list_row }`, sorted `product_position` |
| `category.product` | to-one | `category.product_document_id` (+ `product_position`) | column has_one `product`, `keys: { document_id: product_document_id, locale: locale, is_list_row: is_list_row }` (category's `is_list_row` is always true: the product's draft) |
| `product.categories` | to-many | (the categories' column) | has_many `categories` → category, `keys: { product_document_id: document_id, locale: locale }` (no version: both product versions list the same categories, as Strapi links both) |
| `article.categories` | to-many | link table `article_category`, a row per article **row** and category document; `position` = order in the article's list | has_many `categories` → article_category, `foreign_key: article_id` |
| `category.articles` | to-many | (the same link rows); `article_position` = order in the category's list | has_many `articles` → article_category, `keys: { category_document_id: document_id, locale: locale, is_list_row: is_list_row }` (the article **drafts** of the category's locale, Strapi's admin read) |
| link → category | has_one | `article_category.category_document_id` | column has_one `category`, `keys: { document_id: category_document_id, locale: locale }` |
| link → article | has_one | `article_category.article_id` | column has_one `article` (by id) |

The published read of `category.articles` (chunk 10: published article versions in a category)
needs `is_list_row = false` on the link, which a relation can't state (no literal key); chunk 10
reads it with a `where` on `article_category` (`populate.md`).

## Link components (the design that reuses chunks 04-06)

A link table is a **component type with one field**: the target's document id. It hangs under
its storing row through a parent column and a `position`, exactly like `perk` under `plan`, and
is stamped on insert by `content::component_before_insert` with its entry's `entry_type`,
`entry_id`, `created_by_id`, `locale`, and (links only) `is_list_row`. Therefore:

- `component_tree` / `copy_tree` / `delete_tree` include links → publish copies them to the
  published row, discard copies them back, unpublish and delete remove them, duplicate and
  "fill in from another locale" copy them (`consistency.md` for the two extra checks).
- `entry_tree_row` (the status view) includes them → adding or removing a relation makes a
  published entry **Modified** (Q3, Strapi's behaviour), with no `status` change.
- `snapshot_of` / `restore_snapshot` include them as tree items → history versions hold the
  entry's links (chunk 13's `links: []` placeholder stays empty; links are tree items).
- The editorial rule guards them by their stamps → whoever may edit the storing entry may
  connect, disconnect and reorder (Q1).

Catalogue additions in `lib/content.rhai` (names binding):

- `link_types()` → `["article_category", "social_media_card_logo", "brands_logo",
  "faq_block_faq", "pricing_plan", "related_articles_article", "related_products_product",
  "testimonials_testimonial"]`; `is_link(k)`. `component_types()` gains `link_types()`, so
  `walk_tables()` and `history_tables()` include them.
- `link_target(k)` → `#{ type, column }`: article_category → `#{ type: "category", column:
  "category_document_id" }`; the component ones in `component-relations.md`.
- `all_places()` gains `place("article_category", "article_id", "article", "categories",
  "Categories", false)` and the component places (`component-relations.md`).
- `component_fields(k)` for a link: one `field(<target column>, "relation", <label>)` with
  `target` = the target type; `article_category` also `article_position` (kind `int`, label
  "Order in category"). `copy_columns(k)` follows (`position` is copied by `copy_tree`).
- `main_field(k)` for a link: its target column (`form_fields`, history labels).
- `fields(t)` gains the to-one relation fields, kind `relation`, `single: true`, `target:
  "product"`, `column: "product_document_id"`: `plan.product` and `category.product`. They are
  then copied by publish, discard, clone, restore and the translation fill (all copy
  `fields(t)`), and count in `content_changed` (a changed product moves `updated_at`: Modified).
  `product_position` is **not** a field: reordering a product's list doesn't change the plan.
  `fields_problem` skips kind `relation` (the hooks check targets, below).
- `relation_fields(t)` → what `describe_fields` sends for the web (`relation-field.md`):
  storing fields from the catalogue plus the inverse ones (`category.articles`,
  `product.plans`, `product.categories`) with `inverse: true` and how they are written.

## Our design

### Schema (`tests/schema.sql`, Postgres; also run on an existing database)

```sql
-- the version key on all 12 content tables, computed by Postgres (D&P: article, global, page,
-- plan, product, redirection, testimonial)
ALTER TABLE <t> ADD COLUMN IF NOT EXISTS is_list_row boolean
  GENERATED ALWAYS AS (published_at IS NULL) STORED;
-- types without D&P: blog_page, category, faq, logo, product_page
ALTER TABLE <t> ADD COLUMN IF NOT EXISTS is_list_row boolean GENERATED ALWAYS AS (true) STORED;
-- the dotted columns need one target row per key set (skill: two matches fail on Postgres)
CREATE UNIQUE INDEX IF NOT EXISTS <t>_doc_locale_version ON <t> (document_id, locale, is_list_row);

-- to-one, stored on the many side
ALTER TABLE plan ADD COLUMN IF NOT EXISTS product_document_id text,
                 ADD COLUMN IF NOT EXISTS product_position integer;
CREATE INDEX IF NOT EXISTS plan_product ON plan (product_document_id, locale, is_list_row, product_position);
ALTER TABLE category ADD COLUMN IF NOT EXISTS product_document_id text,
                     ADD COLUMN IF NOT EXISTS product_position integer;
CREATE INDEX IF NOT EXISTS category_product ON category (product_document_id, locale, product_position);

-- many-to-many: a link component under the article row
CREATE TABLE IF NOT EXISTS article_category (
  id text PRIMARY KEY DEFAULT 'article_category:' || substr(md5(random()::text), 1, 16),
  article_id integer NOT NULL REFERENCES article(id) ON DELETE CASCADE,
  category_document_id text NOT NULL,
  position integer,            -- order in article.categories
  article_position integer,    -- order in category.articles
  updated_at timestamptz,
  entry_type text, entry_id integer, created_by_id text, locale text,
  is_list_row boolean NOT NULL,
  UNIQUE (article_id, category_document_id)
);
CREATE INDEX IF NOT EXISTS article_category_list ON article_category (article_id, position);
CREATE INDEX IF NOT EXISTS article_category_target
  ON article_category (category_document_id, locale, is_list_row, article_position);
-- app_notify trigger as on the component tables; entry_tree_row gains
--   UNION ALL SELECT id, entry_type, entry_id, updated_at FROM article_category
```

Ids are text in the component format (`article_category:<16 hex>`; a UUID-shaped text id is
bound as binary, FEEDBACK.md). No FK on document ids (not unique). The source FK cascades as a
safety net; actions still delete links themselves (scenario tests don't run cascades).

### Tables (`table/*.yaml`)

- All 12 content tables: `is_list_row: { type: bool, label: List row, flags: [calculated] }`,
  the column Postgres computes (the `expr:` goes). Nothing in the app sets it.
- `table/article_category.yaml` (title "Article category"), shaped like a component table
  (`table/perk.yaml`): `id` (string, id, auto); `article_id` int with `references: { table:
  article, kind: has_one, name: article }`, dotted `article.title`, `article.document_id`;
  `category_document_id` string, label "Category", with the has_one `category` above, dotted
  `category.name`; `position`, `article_position` int; `updated_at`, `entry_type`, `entry_id`,
  `created_by_id`, `locale`, `is_list_row`; `deny: { actions: [delete_all] }`; the component
  hooks (`content::component_normalise`, `component_before_insert`, `component_moved`,
  `component_validate`, `component_delete_refusal`) plus the link checks below.
- `article`: `references: categories`; column `categories_count` (`rollup: { relation:
  categories, op: count }`, label "Categories"); `postgres.listen` += `article_category`.
- `category`: `product_document_id` (label "Product") with the has_one `product`, dotted
  `product.name` (label "Product"), `product_position`; `references: articles`; column
  `articles_count` rollup; `listen` += `article_category`, `product`.
- `plan`: `product_document_id`, has_one `product`, dotted `product.name`, `product_position`;
  `listen` += `product`.
- `product`: `references: plans, categories` as in the table above; `plans_count`,
  `categories_count` rollups; `listen` += `plan`, `category`.
- `datasource/contrapi.yaml` editorial rule: the 8 link tables join the owned component list.
- Desktop dropdown for `product_document_id`: not offered. A multi-key has_one column gets a
  plain input on the desktop form (skill, relations.md); the desktop admin pastes a document id
  and sees `product.name` beside it, or edits the plan from the product's Plans tab. Enough for
  break-glass use; the web is where people link entries.
- Desktop link admin: plain binder page `page/article_category.yaml` (menu Content → Article
  categories); every write runs the hooks.

### Hooks: the rules (messages binding; the scenarios match on them)

Link tables (`content::link_validate(k, h, record, stored, op, session)`, called from the
component `validate` after `component_validate`; `h` holds `walk_tables()`):

- the target column is set → else `Pick the related entry`;
- no row of the target type with that document id → `The chosen entry isn't a <target>`
  (`a category`, `a product`, `a plan`, `an article`, `a logo`, `an FAQ`, `a testimonial`);
- a localized target with no row in the link's locale → `The chosen <target> has no <Locale
  name> version` (e.g. "The chosen category has no French (fr) version");
- on insert, the same target already under the same parent → `This <target> is already
  connected` (the UNIQUE index backs it);
- `before_patch`: the target column changed → `A connection's entries can't change; remove it
  and add another` (the parent column is already guarded by `component_moved`);
- the published-row lock, owner and language rules: already `component_validate` /
  `entry_refusal` and the editorial rule ("The published version can't be edited; edit the
  draft and publish it", "You may only change your own entries").
- `before_delete`: `component_delete_refusal`, plus: a link whose **target is gone** in its
  locale may always go (cleanup after the target was deleted, `consistency.md`).
- `article_position` / `position` default (before_insert): `with_position` gives `position`;
  `article_position` = last in `(category_document_id, locale, is_list_row)` + 1.
- `component_normalise` for links: `updated_at` moves on insert and when `position` changes,
  **not** when `article_position` changes (reordering a category's list isn't a change of the
  articles).

Content tables (`content::validate`, plan and category; `h` gains `product`):

- `product_document_id` changed and set: no product row → `The chosen entry isn't a product`;
  none in the row's locale → `The chosen product has no <Locale name> version`.
- `normalise`: `product_document_id` cleared → `product_position` = `()`; set or changed with no
  `product_position` given → last of that product's list (same locale, same `is_list_row`) + 1.
- `content_changed` ignores `product_position` (the order belongs to the product's list).
- Clearing a pointer at a gone target on a published row (delete cleanup): the published-row
  lock lets a patch through whose only change is `product_document_id → ()` while no product
  row exists for it in the row's locale (an integrity cleanup, like a component whose entry is
  gone). Nothing else gets past the lock.

### API (`api/admin.yaml`)

- Every content entity: `is_list_row` stays in `filter` (now stored).
- `article_categories` (new, `observe: article_category`), shaped like the component entities:
  columns `[id, article_id, category_document_id, position, article_position, locale,
  is_list_row, category.name, article.title, article.document_id]`; filter `[article_id,
  category_document_id, locale, is_list_row]`; `writable: [article_id, category_document_id,
  position, article_position]`; default sort `position`.
- `plans`: columns += `product_document_id`, `product_position`, `product.name`; filter +=
  `product_document_id`; writable += `product_document_id`, `product_position`.
- `categories`: the same, plus `articles_count`. `articles`: += `categories_count`.
  `products`: += `plans_count`, `categories_count`.
- Every child key column must be in the child entity's `filter` for `via` traversal (1.20 test
  1e): `plans` needs `product_document_id`, `locale`, `is_list_row`; `categories` the first two;
  `article_categories` `category_document_id`, `locale`, `is_list_row`.

The generated client then has `Articles.categories`, `Categories.articles`, `Products.plans`,
`Products.categories` collections and `Plans.product`, `Categories.product`,
`ArticleCategories.category` references.

## How it is checked

- First, as the implementer's first structure check: `run_data_script` over each relation on the
  seed, both versions and both locales (as E2/E4), `preview_query` to see every key in the SQL,
  and `via` over the admin API on `products.plans` (three keys).
- The writes and refusals: `../scenarios/relations.yaml`.
- Desktop: Article, Category, Plan, Product pages show their relation tabs with names.
- Drift: none possible on content tables (Postgres computes the key). A link's copied key can
  only differ from its entry's if the entry moved between versions, which `content::validate`
  refuses ("Only publishing changes what is published").

## Seed (`../seed/`)

- `article_category.json`: 36 links (Strapi's 44 minus the 8 cross-locale duplicates), id
  `article_category:<Strapi link id, 16 digits>`, the article **row id** (chunk 01 kept
  Strapi's), `category_document_id`, `position` (order in the article), `article_position`
  (order in the category), renumbered 1..n in Strapi's order. Links of published article rows
  are their published copies.
- `plan.product.json` (16 plan rows by id) and `category.product.json` (12 category rows):
  `product_document_id`, `product_position`.
- `component_links.json`, `component_logo.json`: `component-relations.md`.
- `export_links.py`: re-exports the component ones from the reference LaunchPad Postgres.
- Not exported, filled by `tests/make_seed.py` with the statements `tests/schema.sql` runs
  (a content row's `is_list_row` is computed by Postgres): each link's `locale`, `is_list_row`, `entry_type`,
  `entry_id`, `created_by_id` and `updated_at` from its parent row, as for component rows.

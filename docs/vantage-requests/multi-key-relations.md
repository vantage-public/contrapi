# Request: relations joined on several keys, everywhere a relation is used

Vantage 1.20.2, Postgres datasource. Written for the Vantage authors from the Contrapi project
(a Vantage rebuild of the Strapi CMS and its LaunchPad demo). The relations chunk of that
project is paused until this exists; the workaround we were offered is described in
"Why not fold the keys into one column" below, and we decided against it.

## The domain

Strapi stores content as **documents**. One document is several rows of the same table, one per
**locale** and per **version**:

| column | meaning |
|---|---|
| `id` | the row id (integer) |
| `document_id` | the document; the same on every row of the document (text) |
| `locale` | `en`, `fr`, ...; `NULL` on a type that isn't localized |
| `published_at` | `NULL` on the **draft** row; a timestamp on the **published** row |

A type with draft & publish (D&P) has up to two rows per document and locale (draft and
published). A type without D&P has one row per document and locale. A type without i18n has
`locale` NULL. So a row is identified by `(document_id, locale, version)`, where
`version` is `published_at IS NULL` (draft) or not (published).

A relation stores the **target document** (`document_id`), never a target row id: publishing in
our design updates the published row in place, and links to documents never move. Every read of
a relation must then pick the right **row** of the target document, from the source row's own
locale and version. That is a join on two or three keys, one of which is computed.

## The six relations and the matching rules

Types in the LaunchPad schema:

| type | D&P | localized |
|---|---|---|
| article | yes | yes |
| category | no | yes |
| product | yes | yes |
| plan | yes | yes |

Rules (from Strapi's own document service, `getRelationTargetStatus` and
`getRelationTargetLocale`):

| source → target | document | locale | version |
|---|---|---|---|
| both D&P | target document | same locale (target localized) | **same version** as the source row |
| target without D&P | target document | same locale | none: the target has one row |
| source without D&P, target with D&P | target document | same locale | the target's **draft** |
| target not localized | target document | none: match the document only | as above |
| `locale` NULL on both sides | | NULL must equal NULL (null-safe) | |

Applied to LaunchPad:

| relation | kind | stored as | target row picked by |
|---|---|---|---|
| `plan.product` | to-one | `plan.product_document_id` | `product.document_id = plan.product_document_id`, `product.locale = plan.locale`, `product.is_draft = plan.is_draft` |
| `product.plans` | to-many | (other side of the above) | `plan.product_document_id = product.document_id`, `plan.locale = product.locale`, `plan.is_draft = product.is_draft` |
| `category.product` | to-one | `category.product_document_id` | `product.document_id = category.product_document_id`, `product.locale = category.locale`, `product.is_draft = true` |
| `product.categories` | to-many | (other side) | `category.product_document_id = product.document_id`, `category.locale = product.locale` (both product versions list the same categories) |
| `article.categories` | to-many | link table `article_category(article_id, category_document_id, position)` | link rows by `article_id`; from a link to its category: `category.document_id = link.category_document_id`, `category.locale = <the link's article>.locale` |
| `category.articles` | to-many | (other side, same link table) | links whose `category_document_id = category.document_id`, whose article has `locale = category.locale` and is the **draft** |

`is_draft` is a computed column on every D&P table: `expr: 'sql::expr("published_at IS NULL")'`.

## What Vantage 1.20.2 does today (tested)

Every test below used temporary YAML on the running app, reverted afterwards. "Value-based"
means Vantage first reads the parent row, then narrows the target with literal values; the
"correlated" paths (dotted columns, roll-ups, relation expressions) render a subquery instead.

| # | YAML tried | where | result |
|---|---|---|---|
| 1a | `references: { versions: { table: article, kind: has_many, keys: { document_id: document_id, locale: locale } } }` | table load | loads, no warning |
| 1b | same | `.ref("versions")` in `run_data_script`, `preview_query` | **works** (value-based): `... FROM "article" WHERE "document_id" = '<doc>' AND "locale" = 'fr'`; draft row 4 gives rows 4 and 8 (fr draft and fr published) |
| 1c | same | desktop binder | the page mounts with no warning or error; the tab's rows could not be read through the MCP tools, so not verified visually |
| 1d | same | API `/v1/schema` | `has_many: [{ name: "versions", table: "articles", foreign_key: null, keys: { document_id: "document_id", locale: "locale" } }]` |
| 1e | same | API wire: `open_table` with `via: { table: "articles", id: 4, ref: "versions" }` (temporary `auth: none` API) | **works**: rows 4 and 8. Every child key column must be in the entity's `filter`, else ``reference `versions` can't be traversed: `is_list_row` is not filterable on `articles` `` |
| 2a | column `locale: { references: { table: article, kind: has_one, name: peer, keys: { document_id: document_id, locale: locale } } }`; also plan → product with the same keys | table load, `.ref("peer")`, `.ref("probe")` | loads; `.ref` **works** (value-based): `WHERE "document_id" = '<doc>' AND "locale" = 'en'` |
| 2b | the same has_one plus a dotted column `peer.title` | table load | **fails**: ``vantage rejected spec for `article`: implicit reference hop must join the target's id by one key (relation: "peer")``. The same with a one-pair `keys: { document_id: document_id }` |
| 2c | has_one with `foreign_key: document_id` (not the target's id), plan → product, dotted `probe.name` | table load and read | `foreign_key` is **silently ignored**: the dotted column renders `(SELECT name FROM "product" WHERE "product"."id" = "plan"."document_id")`, and Postgres fails with `operator does not exist: integer = text`. `.ref("probe")` likewise renders `WHERE "id" = '<document id>'` |
| 3a | `versions_count: { type: int, rollup: { relation: versions, op: count } }` over 1a | table load | **fails**: ``table `article`, column `versions_count`: a roll-up's relation can't be joined by more than one key (relation: "versions", table: "article")``; the whole table and its page fail to load |
| 3b | `versions_count: { type: int, expr: 'table.ref("versions").count()' }` | table load | **fails**: ``a relation expression's relation can't be joined by more than one key (relation: "versions", table: "article")`` |
| 4a | `keys: { document_id: document_id, locale: locale, is_list_row: is_list_row }`, where `is_list_row` is `expr: 'sql::expr("published_at IS NULL")'` on both tables (has_many and has_one) | `.ref`, `preview_query` | **works** (value-based): `... AND (published_at IS NULL) = true`; draft row 4 gives [4], published row 8 gives [8] |
| 4b | same | API wire, `via` | **works** once `is_list_row` is in the child's `filter`: 4 → [4], 8 → [8] |
| 4c | an `expr:` key in a correlated path | | not testable: every correlated path refuses more than one key (2b, 3a, 3b) |
| 5 | `keys: { document_id: document_id, locale: locale }` on a non-localized table (every `locale` NULL) | `.ref`, `preview_query` | **no match**: renders `"locale" = NULL`; a row's `versions` is empty, not even itself (the one-key `translations` gives the row) |
| 6a | a literal on one side: `keys: { document_id: document_id, is_list_row: true }` | table load | refused by the schema: `/columns: ... is not valid under any of the schemas listed in the 'oneOf' keyword` |
| 6b | `keys: { ..., is_list_row: "true" }` | table load, `.ref` | loads (the parent column isn't checked at load), then `.ref` fails: ``parent row lacks the join column (relation: "probe", column: "true")``. No literal syntax exists |

In short: the value-based paths (`.ref`, API traversal) already take several keys and `expr:`
key columns; every correlated path (dotted columns, roll-ups, relation expressions) takes one
key, and the has_one dotted path takes only the target's id. Nothing compares null-safely and
nothing accepts a literal.

## Why not fold the keys into one column

The suggested workaround was to give every content row two extra text columns,
`entry_key = '<document>:<locale>:<draft|published>'` and
`draft_key = '<document>:<locale>:draft'`, plus a `product_key` / `category_key` on each
relation source holding the target's folded key, and join on those single columns. We decided
not to build it:

- **Duplicated state, kept by hooks.** `document_id`, `locale` and `published_at` already say
  which row this is. The keys repeat them, and every writer (desktop, web, actions, scripts,
  imports, seed) must run the hook that recomputes them. Postgres generated columns would avoid
  the hook, but scenario tests don't compute them.
- **Two extra indexed columns per table**, on all 12 content tables, plus one key column and
  index per relation source.
- **The keys can drift.** A SQL fix, a restore or a bulk import that skips the hook leaves a row
  whose key no longer matches its columns, and relations silently return the wrong row or none.
  Nothing in the schema can check it.
- **Every relation must know the target's shape.** The source's folded key depends on whether
  the target has D&P and i18n (`:published` for a target without D&P, the source's own version
  for two D&P types, `:draft` for a source without D&P). Turning D&P or i18n on for a type means
  recomputing the keys of every row that points at it.
- **It doesn't remove the problem for dotted columns.** Test 2c shows that a has_one through a
  non-id column (`foreign_key: entry_key`) is ignored by dotted columns, so even the folded key
  would not give `category.product.name` in a grid.

A multi-key relation states the rule once, in the YAML, over the columns that already exist.

## The feature we ask for

1. **`keys:` with several pairs, the same in every place a relation is used**: has_one and
   has_many; `.ref()` (already works); binder tabs and "Open <relation>"; dotted columns through
   a has_one (today: target id only); `rollup:` and relation expressions (`table.ref(..)` in
   `expr:`, rule closures `t.ref(..).exists()`); API `has_many` traversal (already works), the
   client's has-one references and child collections, and live narrowing of those collections
   when a key column of a child row changes. Correlated SQL would be
   `WHERE t.a = outer.a AND t.b = outer.b ...`.
2. **A key side may be an `expr:` column**, on either table: the subquery uses the expression
   (`("product"."published_at" IS NULL) = ("plan"."published_at" IS NULL)`), as `where` already
   does. A dotted column of a has_one by id (`article.locale` on a link table) should qualify
   too, so a link table needn't copy its row's locale.
3. **A literal value instead of a column on this table's side**, for "the target's draft":
   ```yaml
   keys: { document_id: product_document_id, locale: locale, is_draft: { value: true } }
   ```
   (A `where: { is_draft: true }` on the relation, as `rollup:` has, would do the same.)
4. **Null-safe equality**: `IS NOT DISTINCT FROM` on Postgres (`IS` on SQLite, `<=>` on MySQL),
   either per key (`locale: { column: locale, null_safe: true }`) or as the default for a pair
   whose columns are both nullable. Today `"locale" = NULL` matches nothing.
5. **`foreign_key:` on a has_one honoured by dotted columns and `.ref()`**, or refused at load,
   instead of being ignored (test 2c).

Key direction as we understand it: `keys: { <target column>: <this table's column or value> }`,
which is what `foreign_key` / `narrow_via` mean today.

## The relations in proposed YAML

`table/product.yaml`:

```yaml
columns:
  is_draft: { type: bool, expr: 'sql::expr("published_at IS NULL")' }
  plans_count: { type: int, rollup: { relation: plans, op: count } }
references:
  # Plans of the same locale and version.
  plans: { table: plan, kind: has_many,
           keys: { product_document_id: document_id, locale: locale, is_draft: is_draft } }
  # Categories (no D&P) of the same locale; both product versions list the same ones.
  categories: { table: category, kind: has_many,
                keys: { product_document_id: document_id, locale: locale } }
```

`table/plan.yaml`:

```yaml
columns:
  is_draft: { type: bool, expr: 'sql::expr("published_at IS NULL")' }
  product_document_id:
    type: string
    label: Product
    references:
      table: product
      kind: has_one
      name: product
      keys: { document_id: product_document_id, locale: locale, is_draft: is_draft }
  product.name: { type: string, label: Product }
```

`table/category.yaml` (no D&P, so the target's draft):

```yaml
columns:
  product_document_id:
    type: string
    label: Product
    references:
      table: product
      kind: has_one
      name: product
      keys: { document_id: product_document_id, locale: locale, is_draft: { value: true } }
  product.name: { type: string, label: Product }
  articles_count: { type: int, rollup: { relation: articles, op: count } }
references:
  # Links from draft articles in this category's locale.
  articles:
    table: article_category
    kind: has_many
    keys: { category_document_id: document_id, article.locale: locale, article.is_draft: { value: true } }
```

`table/article_category.yaml` (the link table; one row per article row and category document):

```yaml
columns:
  id: { type: string, flags: [id, auto] }
  article_id: { type: int, references: { table: article, kind: has_one, name: article } }
  article.locale: { type: string }
  article.is_draft: { type: bool }
  article.title: { type: string, label: Article }
  category_document_id:
    type: string
    references:
      table: category
      kind: has_one
      name: category
      keys: { document_id: category_document_id, locale: article.locale }
  category.name: { type: string, label: Category }
  category_position: { type: int }
  article_position: { type: int }
```

`table/article.yaml`:

```yaml
columns:
  categories_count: { type: int, rollup: { relation: categories, op: count } }
references:
  categories: { table: article_category, kind: has_many, foreign_key: article_id }
```

With this, `article.categories` already works today (one key, by row id). Everything else
needs points 1 to 3. A grid of plans shows `product.name`; `product.plans_count` counts; the
web client's `product.plans` and `plan.product` follow the same rules; and the content admin
never sees a key column.

If dotted columns as key sides (point 2, last sentence) are too much, the link table can store
`locale` and `article_is_draft` itself: they are fixed for the life of a link row (a link belongs
to one article row), so copying them is far less fragile than the folded keys.

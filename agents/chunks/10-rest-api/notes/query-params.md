# Query parameters: parsing, the plan, the errors

How `lib/strapi.rhai` turns `args` into a **plan** (a plain map, no database) and how the plan
becomes one `strapi_rows` read. Golden files: `fixtures/core-*.json`, `fixtures/err-*.json`.

## What Vantage already does

- The query string arrives parsed with bracket nesting (`args.filters["$or"][0].slug["$eq"]`),
  arrays from `[0]`, `[1]` keys, every value as text; `a=1&a[b]=2`, unclosed brackets, more than
  10 levels or 500 pairs are Vantage's own 400 before the action runs (`rest.md`). Nothing to
  build; those 400s are problem+json, not Strapi's shape (allowed difference).
- Bound parameters in `sql::expr("… {} …", [v])` and quoted identifiers (`sql::ident`) in the
  query table: user text never becomes SQL text. Nothing to build.

## What the original does

`utils/src/convert-query-params.ts` (read in full) and the validator. Measured on the
reference (fixtures named in brackets):

### `filters`

- Object or array. Keys are attribute names, `id`, `documentId`, or operators. An unknown
  attribute is **400** `ValidationError` `Invalid key nosuchfield`, `details { key, path: null,
  source: "query", param: "filters" }` (`core-f-unknown-key`); an unknown operator `Invalid key
  $nope at name`, `details.path "name"` (`core-f-bad-operator`).
- A bare value is `$eq` (`filters[name]=Basic`, `core-f-implicit-eq`).
- Operators (LaunchPad uses `$eq` only; the docs list all): `$eq $eqi $ne $nei $lt $lte $gt
  $gte $in $notIn $contains $notContains $containsi $notContainsi $null $notNull $between
  $startsWith $startsWithi $endsWith $endsWithi $or $and $not`. Case rules: `$contains`,
  `$startsWith`, `$endsWith`, `$eq` are case-sensitive; the `i` forms are not.
  `$null`/`$notNull` take `true t 1 false f 0` (any case), else 400 "Invalid boolean…".
- Relations: `filters[product][slug][$eq]=x` (`core-categories-relation-filter`); components:
  `filters[perks][text][$containsi]=support` (`core-f-component`); dynamic zones and media can't
  be filtered (dropped silently).
- `filters[locale]` is an ordinary attribute filter, and it **replaces** the locale scope:
  `locale=en&filters[locale][$eq]=fr` answers the French rows (`core-locale-param-and-filter`);
  with no `locale` parameter, `filters[locale]=fr` answers French (`lp-pages-homepage-fr`) and
  `filters[locale][$in]=[en,fr]` both (`core-locale-filter-in`). Next and TanStack rely on this
  (they send `filters.locale`, never `locale=`).

### `sort`

- `title`, `title:asc`, `title:desc` (any case), comma lists, `sort[0]=…&sort[1]=…`, objects
  `sort[title]=asc`, dotted relation paths. Bad order: 400 `Invalid order. order can only be
  one of asc|desc|ASC|DESC` (`err-bad-sort-order`); unknown field: 400 `Invalid key x`,
  `param: "sort"` (`err-unknown-sort-field`). Nuxt sorts `publishedAt:desc`.
- No sort: database order. On the reference that is row id order in every fixture.

### `fields`

- `fields=name`, `fields[0]=name&fields[1]=price`, comma lists, `*`. `id` and `documentId`
  always come back. Only scalar attributes (and the system `createdAt updatedAt publishedAt
  locale`); unknown: 400 `Invalid key x`, `param: "fields"` (`err-unknown-field`).

### `pagination`

- `page` + `pageSize`, or `start` + `limit`; mixing is 400 `PaginationError` `Cannot use both
  page & offset pagination in the same query` (`err-page-start-mix`).
- Default `pageSize` 25, capped at `maxLimit` 100 (`core-faqs-pagesize-over-max`: asked 500,
  answered `pageSize: 100`). `page=0` falls back to page 1 (`err-page-zero`, 200).
- `withCount` default true; `false` drops `total` and `pageCount` (`core-faqs-nocount`).
- `meta.pagination` is `{ page, pageSize, pageCount, total }` for page paging and
  `{ start, limit, total }` for offset paging (`core-testimonials-offset`).
- `limit=-1`: the reference answered **one** row with `limit: 1` (`core-testimonials-limit-all`),
  against its own code's intent ("-1 = no limit"). See "Decisions" below.

### `locale`

- Absent: the default locale (`en`), unless a `locale` filter is given (above).
- `*`: every locale (`core-plans-locale-all`).
- Unknown code (`de`): a list answers `[]` with total 0 (`err-unknown-locale-list`); a single
  type answers 404 (`err-single-missing-locale`).
- Non-localized types (logo, redirection): the parameter is ignored.

### `status`

- `published` (default) or `draft`. On a draft & publish type `draft` reads the draft rows
  (every document has one); `published` reads the published rows. On a type without draft &
  publish it is ignored (`err-bad-status`: `status=archived` on faqs → 200). Anything else on a
  D&P type: treat as `published` (Strapi's `$null: status === 'draft'`).
- It applies at every populate level to every D&P target (`convertStatusParams` sets
  `query.filters` per model).

### Errors (all `{ "data": null, "error": { status, name, message, details } }`)

| when | status | name | message |
|---|---|---|---|
| unknown type (`/api/nosuchthings`), unknown or missing document, single type with no row in that locale/status, `findOne` on a single type | 404 | NotFoundError | Not Found |
| an invalid key in filters/sort/fields/populate | 400 | ValidationError | Invalid key `<k>` (`at <path>` when nested) |
| bad sort order, bad `$null` value, bad `pagination` numbers | 400 | ValidationError / PaginationError | the reference's words |
| bad token | 401 | UnauthorizedError | Missing or invalid credentials |
| a write without a token allowed to write | 403 | ForbiddenError | Forbidden |

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| `limit=-1` answers one row (a bug in `withDefaultPagination`) | `limit=-1` answers up to `maxLimit` rows, `limit` = the rows sent; an allowed difference |
| Unknown top-level parameters are silently ignored, `status=archived` too | Same (compatibility); listed in contract-tests.md so nobody mistakes it for a check |

## Our design

### The plan (binding shape; scenarios assert on it)

`strapi::plan(type_key, args)` returns either `#{ error: #{ status, name, message, details } }`
or:

```rhai
#{
  type: "plan",                       // table key
  single: false,
  locale: "en",                       // "*" = every locale; () = the filters decide
  status: "published",                // "draft" | "published" | () (type without D&P)
  where: [ "and", [ … ] ],            // the condition tree below, or ()
  order: [ ["name", "asc"], ["id", "asc"] ],   // always ends with id for a stable order
  select: ["name", "price"],          // scalar columns; () = all
  populate: #{ … },                   // normalised populate tree (populate-and-performance.md)
  paging: #{ mode: "page", page: 1, size: 25 },   // or #{ mode: "offset", start: 0, limit: 25 }
  count: true,
}
```

The condition tree (JSON-able, passed to `strapi_rows` as text):

| node | meaning |
|---|---|
| `["and", [n…]]`, `["or", [n…]]`, `["not", n]` | grouping |
| `["cmp", column, op, value]` | `op` ∈ `eq eqi ne nei lt lte gt gte in notIn contains notContains containsi notContainsi startsWith startsWithi endsWith endsWithi between null notNull`; `value` text, a list (in, notIn, between) or a bool (null, notNull) |
| `["rel", column, target_type, target_where]` | `column` holds target document ids (`plan.product_document_id`): `column IN (SELECT document_id FROM <target> WHERE <target_where> AND <locale/status rule>)` |
| `["link", link_table, own_key, target_type, target_where]` | to-many through a link table or the other side's column (`article_category`, `plan.product_document_id` for `product.plans`): `EXISTS (…)` |
| `["comp", child_table, parent_column, where]` | a component field: `EXISTS (SELECT 1 FROM <child> c WHERE c.<parent_column> = t.id AND …)` |

Rules the parser applies (each is a scenario):

- attribute names are Strapi's (`metaTitle`, `CTA`), mapped to columns through the catalogue
  (`response-shape.md` "Names"); `documentId` → `document_id`, `createdAt` → `created_at`,
  `updatedAt`, `publishedAt`, `locale`, `id`;
- a value under a scalar is `$eq`; an operator under an operator's object operand that isn't
  `$and/$or/$not` is 400 at that path;
- `filters[locale]` anywhere at the top level sets `plan.locale = ()` (the filter decides);
- `$null` / `$notNull` values parsed as booleans, else 400;
- dynamic-zone and media keys are dropped (as the reference);
- relations before 03: a `rel`/`link` node on an unbuilt relation becomes `["false"]` (no rows).

### SQL (in `table/strapi_rows.yaml`, populate-and-performance.md)

| op | Postgres |
|---|---|
| eq / ne | `col = {}` / `col <> {}` (NULL rows don't match `ne`: Strapi's `$ne` is `<>` too) |
| eqi / nei | `lower(col::text) = lower({})` / `<>` |
| lt lte gt gte | `col < {}` …, the value cast to the column's type by Postgres |
| in / notIn | `col = ANY({})` / `NOT (col = ANY({}))` with a text array |
| contains / notContains | `col::text LIKE '%' \|\| {} \|\| '%'` (escape `%` `_` `\` in the value) |
| containsi / notContainsi | `ILIKE` |
| startsWith(i) / endsWith(i) | `LIKE {} \|\| '%'` / `LIKE '%' \|\| {}` (ILIKE for `i`) |
| between | `col BETWEEN {} AND {}` |
| null / notNull | `col IS NULL` / `IS NOT NULL` (`true`), the opposite for `false` |

Locale and status are added by the query table, not by the tree: `locale = {}` (or nothing for
`*`/`()`/non-localized types), `published_at IS NULL` / `IS NOT NULL` for D&P types.

### Decisions (ours, documented as allowed differences)

- `limit=-1` → every row up to 100; `meta.pagination.limit` the number sent.
- No sort → `id asc` (the reference's observed order), and every sort ends with `id asc`.
- `fields` naming a non-scalar (a component) → 400 `Invalid key`, as the reference.

## How it is checked

- Scenarios (`scenarios/strapi-translator.yaml`): the plan for each fixture's query string,
  and each 400.
- Contract tests: every `core-f-*`, `core-*`, `err-*` fixture.

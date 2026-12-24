# Populate, LaunchPad's presets, how reads run, the query budget

## What Vantage already does

- A query table built in Rhai with the `sql::` builder (`postgres: rhai:`), taking `args` as
  text, parsing them with `parse_json`, binding every value (`{}`), quoting every name
  (`sql::ident`). Verified (`experiments/zz_strapi_rows.yaml`): one read returned `to_jsonb`
  rows plus `count(*) over ()` in 5 ms end to end over HTTP. Nothing to build but the script.
- `query_log` / `query_stats` (MCP) to count the reads of one request; `perf_*` for the rest.
  Nothing to build.
- Why not `table("article")` reads in the actions: `sql::` isn't available in action bodies
  (probe: `Module not found: sql`), so `$or`, `$not`, case-sensitive `LIKE`, `startsWith` and
  `EXISTS` can't be expressed with `where(col, op, v)`; and a `table()` read of a content type
  computes every `expr:` column (`status`, `published_by_name`, review columns: correlated
  subqueries per row) that the API never sends. One generic query table avoids both.

## What the original does

- `populate`: `*` (one level: every relation, component, media and zone, their scalars),
  `populate=a,b` / `populate[0]=a` (those attributes, one level), objects
  `populate[a][populate][b]=true`, `populate[a][fields]`, `[filters]`, `[sort]`, and for
  zones `populate[dz][on][<uid>][populate]…` (`convert-query-params.ts:convertPopulateObject`).
  On a zone, `populate` other than `*` next to `on` is 400; `on` on a non-zone is 400 `Using
  fragments is not permitted…`; an unknown key is 400 `Invalid key x`, `param: "populate"`
  (`err-unknown-populate`).
- Without `populate`: scalars only (no components, no zone, no relations, no media).
- LaunchPad's six presets **replace** `ctx.query.populate` on `find`/`findOne`:
  `strapi/src/api/{article,blog-page,global,page,product-page,product}/middlewares/*.ts`.
  Measured sizes (bytes of JSON): home page en 32,639; products list 87,604; articles (en, 2)
  124,478; articles draft (3) 267,789; articles fr sorted 340,624 (each article populates
  `categories.articles.dynamic_zone`, so every article repeats its siblings).
- Strapi's document service loads relations per level with joins on its `_lnk` tables and
  components through `_cmps`; plus a separate `COUNT` query per list.

## Our design

### `table/strapi_rows.yaml` (binding)

One query table on the `contrapi` datasource, read-only, never an API entity, never on a page.

| column | type | |
|---|---|---|
| `id` | string, `[id]` | the row id as text (content ids are ints, component ids text) |
| `doc` | string | the row as JSON text: `to_jsonb(t)` minus the private columns, with the four timestamps re-formatted (`to_char(… AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`) |
| `total` | int | `count(*) over ()` when `args.count == "1"`, else NULL |
| `pos` | int | `row_number() over (<the order>)`, so the library can restore the order |

Args (all text): `type` (a table key, checked against the full list of the 12 content types,
`block`, the 31 component tables, and after 03/08 the link and media tables; anything else
throws), `where` (the condition tree of `query-params.md`, JSON), `locale` (`""` = no locale
condition), `status` (`draft`, `published` or `""`), `order` (JSON `[[col, dir], …]`),
`limit`, `offset`, `count`.

The script walks the tree with a recursive function (`fn cond(n) { … }`; if a query-table
script can't define functions, an explicit stack) and returns
`sql::select().from_as(type, "t")…`. It can't `import` from `lib/`, so the table list lives
here and in `lib/strapi.rhai`; a scenario checks they agree. The editorial rule doesn't apply
(the table has no `locale` column) and the `strapi` branch returns early anyway: the library
is the read boundary for the content API (access-and-tokens.md).

### Reading one level (`strapi::read(rows, t, where, locale, status, order, page)`)

One call = one SQL statement = one round trip. It returns the parsed `doc`s in order and the
total.

### Populate (`strapi::populate(rows, t, docs, tree, ctx)`)

The normalised tree: `#{ <attribute>: #{ fields, where, order, populate: <tree>, on: #{ <uid>:
<tree> } } }`; `*` expands to every non-scalar attribute with an empty subtree. For each
attribute, **once per level, for all parent rows together**:

| kind | read |
|---|---|
| component / repeatable | `type` = the component table, `where` = `<parent_column> IN (parent ids)`, order `position` |
| several places in one table at one level (`perks` + `additional_perks`; `CTAs` of hero and cta blocks) | one read with `col_a IN (…) OR col_b IN (…)`, split by which column is set |
| dynamic zone | `block` where `<owner>_id IN (…)` order `position`; then one read per block type present, `block_id IN (…)`, only for the uids the tree's `on` names (all 12 when `*`/`true`) |
| to-one relation (03: `plan.product_document_id`, `category.product_document_id`, `navbar.logo_document_id`, `footer.logo_document_id`) | the target type, `document_id IN (…)`, same locale as each parent (target localized), the request's status (target with D&P) |
| to-many relation (03: link tables `article_category`, `social_media_card_logo`, `brands_logo`, `faq_block_faq`, `pricing_plan`, `related_articles_article`, `related_products_product`, `testimonials_testimonial`; or the other side's column for `product.plans`, `product.categories`) | the link rows by parent id `IN (…)` (one read, in `position` order) then the targets by `document_id IN (…)` (one read), or the other side directly (`plan` where `product_document_id IN (…)`, `product_position` order). `category.articles` reads `article_category` by `category_document_id IN (…)`, locale, and the article version the request's status names (03's `populate.md`), ordered `article_position` |

03's `populate.md` suggests `.ref(<field>)` per entry; we don't use it: a `.ref` is one query
per entry per relation (N+1 over a list of 25 articles). The batched `IN` reads above use 03's
columns and order columns directly, which is all 10 needs from 03.
| media (08) | the media table by id `IN (…)` (one read); before 08 the placeholder, no read |
| `localizations` | the same type, `document_id IN (…)`, `locale <> parent.locale`, same status (one read) |

Rows are attached to their parents by the parent column / document id, in `position` (or
relation order). Children's own `populate` repeats the rule one level down: the number of
reads depends on the **shape of the tree**, never on the number of rows (no N+1).

### LaunchPad's presets (`strapi::populate_preset(t)`, binding)

For `article`, `blog_page`, `global`, `page`, `product_page`, `product`: `find` and `find_one`
replace `args.populate` with the preset, exactly the objects in
`refs/launchpad/strapi/src/api/*/middlewares/*-populate.ts` (copied as Rhai maps; they are
LaunchPad's data, not Strapi's code). The other six types honour the client's `populate`.
The actions' `description` says so (it shows in `/openapi.json`); `respond` can't set a
custom header. Q4 asks whether to keep the presets server-side or let a
future frontend send its own.

### Query budget per request (the performance pass checks these)

Count with `query_log` on, one request each, warm. Each row is a ceiling.

> **2026-12-24, relations built (chunk 03):** the reads below grew (link table + target per
> relation, and the targets' own children): home page 41, products list 24, article list 16,
> global 8. Each populate level's reads now go to Postgres as **one statement**
> (`strapi_rows` `batch`, FEEDBACK.md "A query table can't answer rows of several tables"), so
> statements per request = levels + root: home page 7, pricing 7, products 7, articles 7,
> global 4, blog-page / product-page 3. Warm p50 / p95 on the desktop (20 runs,
> `agents/chunks/03-relations/populate/measure-after-batch.tsv`): home page 51 / 59 ms, products
> 46 / 55, articles 38 / 47, global 15 / 26 — within the time budget below while the answers are
> 3–6× larger.

| request (golden file) | reads | why |
|---|---|---|
| `lp-global-en` | 9 | global 1, seo 1, navbar 1, footer 1, link 1 (5 places of one table), logo 1 (03), media 0 (placeholder) / 1 (08), + token check 0 (no token) |
| `lp-pages-homepage-en` | ≤ 32 | page 1, localizations 1, seo 1, block 1, block types present ≤ 10, nested components ≤ 10 (button, cards, ray items, top items, steps, launches, form, inputs, section, people, icon links, links), relations ≤ 6 (03), plan children 3 |
| `lp-products-en` | ≤ 16 | product 1, perks 1, localizations 1, block 1, related_products_block 1, products 1 (03), plans 1, plan perks+CTA 2, plan product 1, plan localizations + children 3, categories 1, categories' articles + zone 3 |
| `lp-articles-locale-en` | ≤ 16 | article 1, localizations 1, seo 1, block 1, 2 block types, their CTAs/articles 2, categories (link + rows) 2, categories' product 1, categories' articles + zone + CTAs 4 |
| `core-*` (no preset) | 1 + one per populated attribute per level | |
| any `find` with `withCount` | + 0 | the count rides on the page read; a page past the end (0 rows, offset > 0) costs one more read |

Time budget (local Postgres, warm, single client): p95 ≤ 25 ms for `lp-global-en` and the
`core-*` reads, ≤ 60 ms for the home page and the product and article lists. CPU in the action
(shaping 100–300 KB of JSON in Rhai) is the risk, not the database: measure it with `perf_stats`
and an empty-populate request first. If the article lists miss the budget, the fallback is to
let Postgres build the nested JSON (`jsonb_agg` per level in one statement) for the preset
shapes; decide only from measurements (Q5).

### Not done (and why)

- Caching: the reference has none; LaunchPad caches on its side (`'use cache'`). Adding one
  would make the comparison unfair. Possible later as ours.
- `populate[x][count]=true` (relation counts): not in LaunchPad or the docs' core list; 400
  `Invalid key count` until asked for (Q6).

## How it is checked

- Contract tests for every `lp-*` and `core-*populate*` file.
- The budget table: one `query_log` run per row, recorded in `ux-review.md`'s performance
  section of the chunk.
- Scenarios: the populate tree normalisation (`*`, arrays, objects, `on`, the preset override,
  the 400s), and that the plan of reads for the home-page preset names each table once per
  level (`strapi::read_plan(t, tree)` is a pure function the scenario calls).

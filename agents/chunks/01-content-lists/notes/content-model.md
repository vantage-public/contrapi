# Content model: the 12 content-type tables (scalar columns)

Chunk 01 builds the 12 tables with their scalar columns only. Relations, media, components,
dynamic zones and the Blocks editor arrive in their own chunks (marked "later chunk NN" below).
Source: `refs/launchpad/strapi/src/api/*/content-types/*/schema.json` (LaunchPad on Strapi 5.58,
studied against Strapi 5.66 in `refs/strapi`) and the rows in `refs/launchpad/strapi/.tmp/data.db`.

## What the original stores

- One SQL table per content type (`articles`, `blog_pages`, … plural). One row per
  **document × locale × status**: a draft row (`published_at` NULL) and, once published, a second
  row (`published_at` set) with the same `document_id` and `locale`. On publish Strapi copies the
  draft into the published row and gives both the same `updated_at`.
- Types **without** draft & publish (blog_page, category, faq, logo, product_page) keep **one row
  per document and locale, with `published_at` always set** (the seed confirms: category 18 rows,
  9 documents, 18 published). They never have a draft row.
- Non-localized types (logo, redirection) store `locale` as NULL.
- `document_id`: a 24-character lowercase cuid2 (`p6khbwj0s2g1y8xgtl8rpsys`), shared by every
  row of one entry across locales and statuses. The LaunchPad site and every relation address an
  entry by it.
- Every table also has `id` (INTEGER, per row), `created_at`, `updated_at` (epoch milliseconds in
  SQLite), `created_by_id`, `updated_by_id` (admin user ids; NULL in all seed rows, which were
  imported). No `first_published_at`: Strapi adds it only behind the experimental flag
  `features.future.experimental_firstPublishedAt`
  (`packages/core/utils/src/content-types.ts:hasFirstPublishedAtField`), which LaunchPad does not
  set.
- No database UNIQUE or NOT NULL constraints on content fields: `required` and UID uniqueness are
  checked by Strapi's services. UID availability is checked among **drafts of the same locale**
  (`content-manager/server/src/services/uid.ts:checkUIDAvailability`, `status: 'draft'`). UID
  values must match `^[A-Za-z0-9-_.~]*$`.
- `required` is enforced on publish only for draft & publish types (a draft may be incomplete);
  on save for the others. That logic belongs to chunks 02 and 06, not here.

## Columns every table gets

| column | SQLite | Vantage `type:` / flags | why |
|---|---|---|---|
| `id` | `INTEGER PRIMARY KEY` | `int`, `[id, auto]` | one id per row (draft and published rows differ); seed keeps Strapi's ids so rows can be compared one to one |
| `document_id` | `TEXT NOT NULL` | `string`, `mandatory` | the entry's identity across locales and statuses; relations point at it (decision 2026-12-16). Seed keeps Strapi's values so the LaunchPad site's ids stay valid. New entries get one from a hook in chunk 02 (open question Q3 on the format) |
| `locale` | `TEXT` (NULL on logo, redirection) | `string` | `en` / `fr`; kept on the two non-localized tables too (always NULL) so every table has the same shape and the same reads |
| `published_at` | `TEXT` ISO | `timestamp` | NULL = the draft row; set = the published row. On non-D&P types always set |
| `created_at` | `TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now'))` | `timestamp` | shown in lists ("createdAt" column of 5 types) |
| `updated_at` | same default | `timestamp` | needed for the Modified status (draft newer than published) and for "updatedAt" in lists |
| `created_by_id` | `INTEGER` NULL | `int`, references the admin person table of `session:` | Strapi shows Created by / Last update by in the edit view side panel (chunk 02) and as filters; NULL in the seed. Filled by a hook from `session` in chunk 02 |
| `updated_by_id` | `INTEGER` NULL | same | same |

Not added: `first_published_at` (not stored by the original; chunk 06 may add it as ours).

Indexes for every table (SQLite):

```sql
-- one draft and one published row per document and locale
CREATE UNIQUE INDEX <t>_doc_locale_status ON <t>(document_id, coalesce(locale, ''), published_at IS NULL);
CREATE INDEX <t>_locale_status ON <t>(locale, published_at);
```

and for UID fields: `CREATE UNIQUE INDEX <t>_slug_draft ON <t>(slug, coalesce(locale,'')) WHERE published_at IS NULL;`
(article, page, product). The seed satisfies all of these (checked).

Dates: Strapi stores epoch milliseconds; the seed files already hold them as
`2024-08-07T10:10:39.444000Z` (UTC, Vantage's own timestamp shape).

## Our names

Vantage table key = SQLite table name = Strapi singular name with `_`: `article`, `blog_page`,
`category`, `faq`, `global`, `logo`, `page`, `plan`, `product_page`, `product`, `redirection`,
`testimonial`. Strapi field names are kept as column names (they are already snake_case), so the
Strapi-shaped API of chunk 10 maps one to one. Display names (menu and page titles) are Strapi's
`info.displayName`, listed per type below.

## Types at a glance

| key | display name (menu) | kind | draft & publish | localized | seed rows / documents / published | title column |
|---|---|---|---|---|---|---|
| article | Articles | collection | on | yes | 11 / 3 / 5 | title |
| blog_page | /blog | single | off | yes | 2 / 1 / 2 | heading |
| category | Categories | collection | off | yes | 18 / 9 / 18 | name |
| faq | FAQ | collection | off | yes | 14 / 7 / 14 | question |
| global | Global | single | on | yes | 4 / 1 / 2 | admin_title |
| logo | Logos | collection | off | **no** | 16 / 16 / 16 | company |
| page | Pages | collection | on | yes | 16 / 4 / 8 | slug |
| plan | Plans | collection | on | yes | 16 / 4 / 8 | name (Strapi's mainField is `id`, see anti-patterns) |
| product_page | /products | single | off | yes | 2 / 1 / 2 | heading |
| product | Products | collection | on | yes (every field per locale; corrected by 07) | 20 / 5 / 10 | name |
| redirection | Redirection | collection | on | **no** | 4 / 2 / 2 | source |
| testimonial | Testimonials | collection | on | yes (seed has `en` only) | 14 / 7 / 7 | text |

"title column" is Strapi's list `mainField` (from `strapi_core_store_settings`): it gets
`flags: [title]` and is the link to the entry in lists.

Per-field localization: in Strapi a localized type may mark a field non-localized; its value is
copied to every locale when a locale is created (`document-service/internationalization.ts:
copyNonLocalizedFields`).

> **Corrected by 07: every LaunchPad field is per locale.** Strapi counts every `uid` and every
> relation as localized (`i18n/server/src/services/content-types.ts:isLocalizedAttribute`), so
> `product.slug` is per locale like the rest; the equal en/fr slugs in the data come from
> filling French in from English. Nothing is kept equal across locales (07 Q1). The rest of
> this paragraph is superseded.

In LaunchPad only `product.slug` is non-localized (and the relations
`article.categories`, `category.product`, `category.articles`, `plan.product`, `product.plans`,
`product.categories`, which carry no i18n option). The column is still stored per row; keeping
it equal across locales is chunk 07.

## Column type mapping

| Strapi type | SQLite | Vantage `type:` | note |
|---|---|---|---|
| string | TEXT | `string` | single line |
| text | TEXT | `string` | multi-line input in chunk 02 |
| uid | TEXT | `string` | slug; generated from its target in chunk 02 |
| integer | INTEGER | `int` | |
| boolean | BOOLEAN | `bool` | declare `BOOLEAN`, not 0/1 INTEGER |
| blocks | TEXT (JSON text) | `string` | stored as the JSON text Strapi stores; never in a list; the editor is chunk 02 |
| datetime (system) | TEXT | `timestamp` | |

`searchable` flag: every string/text/uid column, as Strapi's search does
(`database/src/query/helpers/search.ts:applySearch` searches `id` and all string-like columns, and
number columns too when the query is a number). Not the blocks column.

## The 12 types

Only the type's own columns are listed; add the common columns above to each.

### article (collection, D&P on, localized)

| column | Strapi type | Vantage | required | other |
|---|---|---|---|---|
| title | string | `string`, `[title, searchable]` | no | localized |
| description | text | `string`, `[searchable]` | **yes** (on publish) | localized |
| slug | uid | `string`, `[searchable]` | no | UID target `title`; unique among drafts per locale |
| content | blocks | `string` (JSON text) | no | localized; up to ~6.5 KB in the seed |

Later: `seo` component `shared.seo` (chunk 04); `categories` many-to-many → category (chunk 03);
`dynamic_zone` [related-articles, cta] (chunk 05); `image` media, single, images/files/videos/audios
(chunk 08).

### blog_page (single, D&P off, localized), display name "/blog"

| column | Strapi type | Vantage | required |
|---|---|---|---|
| heading | string | `string`, `[title, searchable]` | no |
| sub_heading | string | `string`, `[searchable]` | no |

Later: `seo` (04); `dynamic_zone` with all 12 block types (05).

### category (collection, D&P off, localized)

| column | Strapi type | Vantage | required |
|---|---|---|---|
| name | string | `string`, `[title, searchable]` | no |

Later: `product` many-to-one → product; `articles` (inverse of article.categories) (both chunk 03).

### faq (collection, D&P off, localized), display name "FAQ"

| column | Strapi type | Vantage | required |
|---|---|---|---|
| question | string | `string`, `[title, searchable]` | no |
| answer | text | `string`, `[searchable]` | no |

### global (single, D&P on, localized)

| column | Strapi type | Vantage | required |
|---|---|---|---|
| admin_title | string | `string`, `[title, searchable]` | no |
| add_to_cart | string | `string`, `[searchable]` | no |
| your_cart | string | `string`, `[searchable]` | no |
| buy_now | string | `string`, `[searchable]` | no |

Later: `seo` (`shared.seo`), `navbar` (`global.navbar`), `footer` (`global.footer`) components (04).

### logo (collection, D&P off, not localized), display name "Logos"

| column | Strapi type | Vantage | required |
|---|---|---|---|
| company | string | `string`, `[title, searchable]` | no |

Later: `image` media, single, images only, **required** (chunk 08).

### page (collection, D&P on, localized)

| column | Strapi type | Vantage | required | other |
|---|---|---|---|---|
| slug | uid | `string`, `[title, searchable]` | **yes** | default `"slug"`; no target field; unique among drafts per locale. Seed: contact, faq, homepage, pricing |

Later: `seo` (04); `dynamic_zone` with 10 block types (05).

### plan (collection, D&P on, localized)

| column | Strapi type | Vantage | required | other |
|---|---|---|---|---|
| name | string | `string`, `[title, searchable]` | no | |
| price | integer | `int` | no | whole dollars (85 … 15000); the site prints the number with `Intl.NumberFormat` |
| sub_text | string | `string`, `[searchable]` | no | |
| featured | boolean | `bool` | no | default `false`; 4 seed rows hold NULL (read as false) |

Later: `CTA` (`shared.button`), `perks` and `additional_perks` (`shared.perks`, repeatable) (04);
`product` many-to-one → product (03).

### product_page (single, D&P off, localized), display name "/products"

| column | Strapi type | Vantage | required |
|---|---|---|---|
| heading | string | `string`, `[title, searchable]` | no |
| sub_heading | string | `string`, `[searchable]` | no |
| featured_heading | string | `string`, `[searchable]` | no |
| featured_sub_heading | string | `string`, `[searchable]` | no |
| popular_heading | string | `string`, `[searchable]` | no |
| popular_sub_heading | string | `string`, `[searchable]` | no |

Later: `seo` (04); `dynamic_zone` with all 12 block types (05).

### product (collection, D&P on, localized)

| column | Strapi type | Vantage | required | other |
|---|---|---|---|---|
| name | string | `string`, `[title, searchable]` | no | |
| price | integer | `int` | no | whole dollars (640 … 8000) |
| description | string | `string`, `[searchable]` | no | a `string`, not `text`, in Strapi |
| slug | uid | `string`, `[searchable]` | no | UID target `name`; per locale (corrected by 07: every LaunchPad field is per locale); unique among drafts per locale |
| featured | boolean | `bool` | no | default `false` |

Later: `images` media, multiple, images/files/videos (08); `perks` (`shared.perks`, repeatable)
(04); `plans` and `categories` one-to-many (inverses of plan.product, category.product) (03);
`dynamic_zone` [related-products, cta] (05).

### redirection (collection, D&P on, not localized), display name "Redirection"

| column | Strapi type | Vantage | required |
|---|---|---|---|
| source | string | `string`, `[title, searchable]` | no |
| destination | string | `string`, `[searchable]` | no |

### testimonial (collection, D&P on, localized)

| column | Strapi type | Vantage | required |
|---|---|---|---|
| text | string | `string`, `[title, searchable]` | no |

Later: `user` component `shared.user` (04). The seed has English rows only.

No type has `unique: true`, `min`/`max`, `minLength`/`maxLength` or an enumeration on a scalar
field; those appear only inside components (`shared.seo`: metaTitle max 60, metaDescription
min 50, chunk 04).

## Not in our tables

- Strapi's `*_cmps` (component links), `*_lnk` (relation links) and `files_related_mph` (media
  links): replaced by chunks 03, 04, 05, 08 per the decisions in `agents/README.md`.
- The users-permissions `User` collection type that Strapi's menu also lists: end-user accounts,
  "Around the request" (chunks.md).

## Seed

`../seed/<key>.json`: every row of each table (all locales, drafts and published), with exactly
the columns above, booleans as `true`/`false`, dates as ISO UTC text, `article.content` as JSON
text. 137 rows in total. Load order doesn't matter in chunk 01 (no references between them yet).

## How it is checked

Reads only, no business logic in this chunk, so no scenario test. The implementer checks each
table with `run_data_script` (`table("article").list()`; counts per locale and status match the
table above) and opens each list page.

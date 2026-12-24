# Strapi's `populate` for relations (input for chunk 10, the Strapi v5 REST API)

> **Built 2026-12-24** (`lib/strapi.rhai` `relations_with`, `relation_spec`, `relation_filter`;
> `table/strapi_rows.yaml` node `rel` and `batch`). Contract tests: 90/90 on a fresh database, the
> "waits for 03" allowances removed; Strapi's cross-locale seed links are the one allowed
> difference (`10-rest-api/notes/contract-tests.md`). Each populate level is one statement.
> Decisions this note left open: a relation filter reaches only the request's version of a draft
> & publish target (security review 2026-12-24; category.articles also narrows its links by
> `is_list_row`), and a Public draft request is refused on every type when the drafts switch is
> off; the version populated targets are read in is the request's `status`, also under a type without
> draft & publish; `populate[x][sort]` on a link relation sorts the targets after the link read.

What chunk 10's actions must return for relations, so LaunchPad's frontend
works unchanged against contrapi. Strapi v5 behaviour from `refs/strapi`
(`packages/core/core/src/services/document-service/`, `packages/core/utils/src/convert-query-params.ts`).

## The shape (Strapi v5: flat, no `data` / `attributes` wrapper)

`GET /api/articles?populate=categories&locale=fr`:

```json
{ "data": [ {
    "id": 7, "documentId": "oqtq05m9iz4bryv5ryjf5wz2", "title": "…", "locale": "fr",
    "createdAt": "…", "updatedAt": "…", "publishedAt": "…",
    "categories": [
      { "id": 12, "documentId": "f0hsc82gdj5yax2ukpvx394s", "name": "contenu", "locale": "fr",
        "createdAt": "…", "updatedAt": "…", "publishedAt": "…" } ] } ],
  "meta": { "pagination": { "page": 1, "pageSize": 25, "pageCount": 1, "total": 1 } } }
```

- To-many: an array in the relation's order (ours: `position`, or `article_position` /
  `product_position` on the inverse sides); `[]` when none.
- To-one (`plan.product`, `navbar.logo`): an object or `null`.
- Each related entry: its scalar attributes, `id` (the **row** id of the target row read; ours
  keeps the published row's id across publishes, so it is stable as in Strapi between
  publishes), `documentId`, `locale` (localized types), timestamps, `publishedAt` (D&P types).
  Not its own relations, components or media unless populated deeper.
- Unpopulated relations are **absent** from the entry (not `null`, not ids).

## Which rows are read

The request's `status` (default `published`) and `locale` (default the default locale) apply to
the related entries, exactly our keys:

- `status=published`: the source's published row; its relations read published targets (a link
  to a target never published is left out, as Strapi does). Our `is_list_row = false` rows and
  their links.
- `status=draft`: draft rows and draft targets (`is_list_row = true`).
- A target without D&P (category, faq, logo) has one row; it is returned for both statuses.
- `category.articles` with `status=published`: the published article rows whose links name the
  category in that locale: `article_category.where({ category_document_id, locale,
  is_list_row: false })` sorted `article_position` (a relation can't hold the literal `false`,
  `storage.md`).

## `populate` forms chunk 10 must accept

| form | meaning |
|---|---|
| `populate=*` | every first-level relation, component, dynamic zone and media field |
| `populate=categories,product` / `populate[0]=categories` | the named fields |
| `populate[categories]=true` / `populate[categories][populate]=*` | nested |
| `populate[categories][fields][0]=name` | only `id`, `documentId` and the listed fields |
| `populate[categories][filters][name][$eq]=x`, `[sort]=name:asc` | filter and sort the related list |
| `populate[dynamic_zone][on][dynamic-zone.pricing][populate][plans]=true` | per-component populate in a zone (LaunchPad uses this form) |

LaunchPad's frontend (`next/lib/strapi/client.ts`) sends little `populate` itself: its Strapi
sets each route's populate in route middlewares (`strapi/src/api/*/middlewares/*-populate.ts`,
checked: page 139 lines, product-page 141, blog-page 134, product 63, article 58, global 42).
They populate article `categories` (with each category's `articles`), `dynamic_zone` with each
block's relations (pricing `plans` with their perks and product, brands `logos` with image,
testimonials `testimonials` with user, faq `faqs`, related-articles `articles`,
related-products `products`), product `categories` and `plans`, and global `navbar.logo`,
`footer.logo`. Chunk 10 copies those trees as its defaults per route; every one is a walk of
`component_tree` plus one read per relation field with the keys above.

## How 03 makes it cheap for 10

- Every relation has a declared relation with the right keys: a populate is `.ref(<field>)` on
  the source row (value-based, one query per relation per entry) or a dotted column for the
  title. Batch over many entries: one `where(<target column>, in [...])` per field.
- `content::relation_fields(t)` and `component_fields(k)` already list every relation field with
  its target, column and order column: 10's populate walker reads them instead of a second list.

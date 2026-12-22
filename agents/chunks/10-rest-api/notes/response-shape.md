# Response shape: documents, components, zones, relations, media, names

What every answer looks like, built by `strapi::shape(...)` from the rows `strapi_rows`
returns. Golden files: every `fixtures/lp-*.json` (LaunchPad's real answers) and `core-*.json`.

## What Vantage already does

- The action's return value is sent as JSON, `respond(status, body, headers)` sets the rest.
  Nothing to build.
- Row data comes from Postgres as JSON (`to_jsonb`), parsed with `parse_json` (probe). Nothing
  to build.
- The content model catalogue in `lib/content.rhai` (fields, component places, zones). We read
  it.

## What the original sends

### Envelope

- List: `{ "data": [ … ], "meta": { "pagination": { … } } }`.
- One document (`findOne`, single type): `{ "data": { … }, "meta": {} }`.
- Error: `{ "data": null, "error": { status, name, message, details } }`.
- `content-type: application/json; charset=utf-8`.

### A document (v5: flat, no `attributes` wrapper)

Keys in this order (`lp-products-en`): `id` (row id, integer), `documentId`, the scalar
attributes in schema order, `createdAt`, `updatedAt`, `publishedAt`, `locale` (localized types
only), then the populated attributes in populate order.

- Timestamps: ISO UTC with milliseconds and `Z` (`2024-08-07T10:40:21.837Z`).
- `publishedAt`: `null` on a draft row; types without draft & publish always have it set (their
  one row is "published"; `logo`, `faq`, `category`).
- `blocks` (`article.content`) and `json` (`seo.structuredData`): JSON values, not text.
- Not sent: `createdBy`, `updatedBy` (private in the content API), passwords.

### Components (`core-plans-populate-object`, `lp-global-en`)

- Single: an object `{ id, <fields…>, <populated children…> }` or `null`; repeatable: an array
  in order. `id` is the component row's integer id. No `documentId`, no timestamps.
- Not populated: the key is absent.

### Dynamic zones (`lp-pages-homepage-en`)

- An array in zone order; each item `{ __component: "dynamic-zone.hero", id, <fields…>,
  <populated children…> }`. Without populate the key is absent; with `populate[dz]=true` or
  `*` each item has its scalar fields only.

### Relations

- To-one: the target document `{ id, documentId, …scalars, createdAt, updatedAt, publishedAt,
  locale }` or `null`; to-many: an array, in the relation's order. Only rows of the request's
  status (published by default) and the source row's locale (`core-relation-*`).
- Not populated: the key is absent.

### Media (`core-logos-media`, `lp-global-en` navbar logo)

`{ id, documentId, name, alternativeText, caption, focalPoint, width, height, formats, hash,
ext, mime, size, url, previewUrl, provider, provider_metadata, createdAt, updatedAt,
publishedAt }`; `formats` is `{ large|medium|small|thumbnail: { ext, url, hash, mime, name,
path, size, width, height, sizeInBytes } }` or `null`; `url` is relative (`/uploads/…`) for the
local provider. Multiple media (`product.images`): an array.

### `localizations` (`lp-pages-homepage-en`)

The document's rows in the **other** locales, same status, as documents (scalars and system
fields only unless the preset populates more: pricing plans populate their localizations'
`perks`, `additional_perks`, `CTA`).

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| camelCase and capitalised field names inside an otherwise snake_case model (`metaTitle`, `URL`, `CTAs`, `Title`) | Our columns stay snake_case (04's decision); the API speaks Strapi's names through one rename table |
| Integer component ids from a shared sequence | Our component ids are `<table>:<16 digits>`; the API sends the number (seeded rows keep Strapi's ids, so they match) |

## Our design

### Names (`lib/strapi.rhai`, binding)

- `api_types()`: the route name → table key and kind:

  | route `{plural}` | table | kind | Strapi uid |
  |---|---|---|---|
  | `articles` | article | collection | api::article.article |
  | `blog-page` | blog_page | single | api::blog-page.blog-page |
  | `categories` | category | collection | api::category.category |
  | `faqs` | faq | collection | api::faq.faq |
  | `global` | global | single | api::global.global |
  | `logos` | logo | collection | api::logo.logo |
  | `pages` | page | collection | api::page.page |
  | `plans` | plan | collection | api::plan.plan |
  | `product-page` | product_page | single | api::product-page.product-page |
  | `products` | product | collection | api::product.product |
  | `redirections` | redirection | collection | api::redirection.redirection |
  | `testimonials` | testimonial | collection | api::testimonial.testimonial |

  A `{plural}` not in the list → 404. The singular names of collections (`article`) and the
  plural of singles are 404 too, as the reference.
- `api_name(table, column)`: the column's Strapi name. Only these differ (everything else is the
  same text): `seo`: `meta_title` metaTitle, `meta_description` metaDescription, `meta_robots`
  metaRobots, `structured_data` structuredData, `meta_viewport` metaViewport, `canonical_url`
  canonicalURL, `meta_image` metaImage; `link`, `button`: `url` URL; `social_media_card`:
  `title` Title, `description` Description; system: `document_id` documentId, `created_at`
  createdAt, `updated_at` updatedAt, `published_at` publishedAt.
- `api_field(parent, place)`: the Strapi name of a component or zone field from 04/05's places:
  plan `cta` → `CTA`; `hero_block` / `cta_block` buttons → `CTAs`; the rest are the place's
  `field` as stored (`perks`, `additional_perks`, `left_navbar_items`, `globe_card`, `top_items`,
  `before_ray_items`, `social_media_icon_links`, `inputs`, `users`, `steps`, `launches`, `seo`,
  `navbar`, `footer`, `user`, `form`, `section`, `link`, `dynamic_zone`). Check every 04/05 place
  `field` against the Strapi schema once; the table in `fixtures/` is the reference.
- `component_uid(k)`: `hero_block` → `dynamic-zone.hero`, `cta_block` → `dynamic-zone.cta`,
  `features_block` → `dynamic-zone.features`, `faq_block` → `dynamic-zone.faq`, `brands_block` →
  `dynamic-zone.brands`, `pricing_block` → `dynamic-zone.pricing`, `launches_block` →
  `dynamic-zone.launches`, `how_it_works_block` → `dynamic-zone.how-it-works`,
  `testimonials_block` → `dynamic-zone.testimonials`, `related_articles_block` →
  `dynamic-zone.related-articles`, `related_products_block` → `dynamic-zone.related-products`,
  `form_section_block` → `dynamic-zone.form-next-to-section`; and back (`block_key(uid)`), for
  `populate[dynamic_zone][on][<uid>]`.
- `attributes(t)`: one list per content type and component table, in Strapi's schema order:
  `#{ name, kind, column, target, place, multiple }`, `kind` ∈ `scalar blocks json component
  repeatable dynamiczone relation media`. Built from `content::fields(t)`,
  `content::child_places(t)`, `content::zone_components(t)` (05's zone place), 03's relation
  catalogue (`content::relation_fields(t)`, `link_types()`, `link_target(k)`, as 03's
  re-spec of 2026-12-22 names them in `03-relations/notes/storage.md`,
  `component-relations.md`) and 08's media fields (a short list here until 08 specs its own). The order matters only for `attributes` listings; JSON key order isn't preserved (Rhai
  maps sort their keys), an allowed difference.

### Building a document

`strapi::doc(t, row, plan_level)`:

- `id`: the row id as an integer; for component rows the digits after `:` (`perk:0000000000000082`
  → 82). A component id that isn't `<table>:<digits>` (made by contrapi after the seed:
  `<table>:<16 hex>`) → the first 13 hex digits read as a number (stable, below 2^53).
- `documentId`, the selected scalars under their Strapi names, `createdAt`, `updatedAt`,
  `publishedAt`, `locale` (localized types only). Timestamps come formatted by the query table
  (`YYYY-MM-DD"T"HH24:MI:SS.MS"Z"` in UTC), so the library copies text.
- `blocks` and `json` columns: `parse_json` of the stored text (02's hooks only store valid
  JSON; a NULL stays `null`).
- Columns that never leave: `publishing`, `created_by_id`, `updated_by_id`, every parent column
  and `position` of component rows, `block.component` (it becomes `__component`), keys and
  computed columns (strapi_rows reads the table's own columns only, no `expr:` columns).

### Media before chunk 08 (decided here)

LaunchPad's Next renders `article.image.url`, `logo.image.alternativeText`,
`item.user.image.url` and `product.images[0].url` without a null check
(`next/components/blog-card.tsx`, `dynamic-zone/brands.tsx`, `testimonials/slider.tsx`,
`products/single-product.tsx`): a `null` media field crashes those pages. So until 08 every
media attribute that a populate asks for answers **one placeholder file object** (an array of
one for multiple media):

```json
{ "id": 0, "documentId": "contrapi-media-placeholder", "name": "placeholder.svg",
  "alternativeText": "Image not migrated yet", "caption": null, "focalPoint": null,
  "width": 1200, "height": 800, "formats": null, "hash": "placeholder", "ext": ".svg",
  "mime": "image/svg+xml", "size": 0.4,
  "url": "data:image/svg+xml;base64,<a grey 1200×800 SVG>", "previewUrl": null,
  "provider": "contrapi", "provider_metadata": null,
  "createdAt": "1970-01-01T00:00:00.000Z", "updatedAt": "1970-01-01T00:00:00.000Z",
  "publishedAt": "1970-01-01T00:00:00.000Z" }
```

A `data:` URL needs no file service: Next's `strapiImage()` leaves a URL that doesn't start with
`/` as it is, and `next/image` serves `data:` sources unoptimised; Nuxt and Astro use plain
`<img>`. After 08 the same function reads the media rows and `url` becomes the `/uploads/<file>`
path that `strapi_media` redirects to the object store (overview.md). Q2 asks whether the user
prefers `null` (some LaunchPad pages break) or real files earlier.

### Single types

`GET /api/global` reads the one document of the type in the plan's locale and status: `data`
the document, `meta {}`; no row → 404 (`err-single-missing-locale`). `fields` and `populate`
apply as on a list (but global's preset overrides populate, `core-single-fields`).

## How it is checked

- Contract tests: every `lp-*` and `core-*` golden file (contract-tests.md).
- Scenarios: `api_name`, `component_uid`/`block_key`, the id rule, the placeholder,
  timestamps copied as sent (`scenarios/strapi-translator.yaml`).

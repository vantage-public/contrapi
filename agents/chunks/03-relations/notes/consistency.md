# Both sides, delete, duplicate, publish and locales

Storage and rules: `storage.md`. Scenarios: `tests/scenarios/relations.yaml`.

## What Vantage already does

- Both sides of a relation read the same rows: `article.categories` and `category.articles` are
  two has_many over one link table; `plan.product` and `product.plans` a has_one and a has_many
  over one column. There is nothing to keep in sync: no second copy exists. Nothing to build.
- Several writes landing together: `atomic: true` on an action (`delete_entries`,
  `clone_entry`, chunk 06's publish). We add the relation writes to those actions.

## Two-sided relations (product↔plan, product↔category, article↔category)

Strapi keeps two-sided order by hand (each link carries both positions, and
`bidirectional-relations.ts` restores the inverse order after a publish). Ours:

- article↔category: one `article_category` row is the relation for both sides; it carries
  `category_position` (the article's list) and `article_position` (the category's list).
  Writing it from either edit view is the same write (scenarios `article-categories`,
  `category-articles`).
- product↔plan, product↔category: the column on the plan / category is the relation; the
  product's list is the has_many over it, ordered by `product_position` (scenario `two-sided`).
- Which version reads which: plans pair draft↔draft and published↔published; a category (no
  D&P) points at the product's draft and both product versions list it; a category lists the
  article drafts in its locale (`storage.md`, key scheme). Strapi's admin shows the same.

## Delete (`action/delete_entries.yaml`, extend; `atomic: true`)

Strapi: link rows cascade with the deleted row (both sides). Ours, in the same run, before the
rows go:

- the deleted rows' own links: `article_category` rows whose `article_id` is a deleted article
  row (the FK cascade does it too; scenario tests don't run cascades);
- links pointing at a deleted category: `article_category` rows whose `category_key` is a
  deleted category row's `entry_key`;
- to-one pointers at a deleted product: plan and category rows whose `product_key` is a deleted
  product row's `entry_key`, **draft and non-D&P rows only**: `patch(product_document_id: ())`.
  A published plan row can't be edited; its pointer reads nothing (the product rows are gone)
  until the plan is published again, which copies the cleared draft. Allowed whoever owns the
  plan (`storage.md`, "Who may change").

Scenarios `delete-cleans-relations`, `author-deletes-own-product`.

## Duplicate (`action/clone_entry.yaml`, extend; becomes `atomic: true`)

Strapi (`controllers/utils/clone.ts`, `document-service/utils/clone-relations.ts`): copies
relations, except two-sided oneToOne / oneToMany, which would take the related entries away from
the original (those make the "This entry can't be duplicated directly" dialog of chunk 02).

- article: its draft's `article_category` rows are copied to the new row, same
  `category_position`, `article_position` = last of each category's list + 1.
- category: `product_document_id` copied (`product_position` = last + 1); the links of the
  **drafts** that list the source category are copied with the new category document id, each
  at the end of its article's list (`category_position`) and in the source's order in the new
  category's list.
- plan: `product_document_id` copied, `product_position` = last + 1.
- product: plans and categories **not** copied (one-to-many from the product).

Scenario `clone-relations`.

## Publish, unpublish, discard (chunk 06; scenarios `publish-carries-relations`,
`modified-by-relations`, `publish-warns-draft-relations`, all `skip:` until 06)

What publishing must carry, so chunk 06 builds it:

- article: the published row's links are replaced by copies of the draft's links (same
  category document ids and positions; `category_list_key` becomes `:published`). The published
  row keeps its id (06's decision), so nothing else is re-linked.
- plan, category: `product_document_id` and `product_position` are columns of the row: the
  draft-to-published copy carries them; the hook recomputes `product_key` with the published
  version.
- A published plan pointing at a product that has no published row reads no product (Strapi
  drops the link on publish); once the product is published it appears without publishing the
  plan again. Strapi gets the same effect through `bidirectional-relations.ts`; ours falls out of
  the key.
- The link hook refuses writes on a published article row. Publishing must still write them:
  06 decides how (recommended: move that check to a datasource rule script on `article_category`
  for the `admin` API, with an `exceptions:` entry for the publish action, so the desktop and the
  publish action pass).
- "Modified": a relation-only change to a published entry should read Modified (Q3). For to-one
  it does already (`product_document_id` moves `updated_at`). For to-many, recommended: compute
  it (draft links differ from published links, a relation expression in `status`), not a stored
  stamp.
- Warning when publishing an entry whose related entries are drafts or modified (Strapi's
  "relations not published" confirm): 06.
- Unpublish deletes the published row; its links go with it (as delete). Discard draft copies
  the published row's links back to the draft.

## Locales (chunk 07)

Relations are per locale in Strapi 5 (separate link rows per locale row; the schema's
relations carry no i18n option). Ours too: the keys hold the locale. Creating a translation
starts with no relations (Strapi), or "fill in from another locale" copies them mapped to the
same documents (07 decides; a target missing in the new locale is dropped with a note).

## Components (chunk 04)

The nine component relations (`storage.md`) are all one-way and to-many (plus two
to-one logos). With the decided "one table per component type, parent column per place", a
component row is a source like an entry: chunk 04 gives each its link table
(`<component>_<target>`, with `<target>_position`) or, for the to-one logos, a
`logo_document_id` column, and the key from `relation_key()` using the parent entry's locale and
version. Names in chunks.md (`social_media_card_logo`, `brands_logo`, `faq_block_faq`,
`pricing_plan`, `related_articles_article`, `related_products_product`,
`testimonials_testimonial`) stand.

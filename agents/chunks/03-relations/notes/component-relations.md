# Relations inside components and dynamic-zone blocks

The relation fields chunks 04 and 05 left as placeholders ("Relation, waits for 03"). Keys,
link components and hooks: `storage.md`. The web field: `relation-field.md`. Publish, delete
and the rest: `consistency.md`.

## What Vantage already does

- Multi-key relations (1.21) with stored keys: names in grids, counts, tabs, the API's
  collections. Nothing to build.
- The component machinery of 04/05 (`all_places`, `component_before_insert` stamps,
  `component_tree`, `copy_tree`, the component entities in `api/admin.yaml`, the web's
  `ComponentDraft`): a link table is one more component type with one field. Nothing new to
  build for copying, deleting, publishing, history or rights.

## The fields (LaunchPad schema; all one-way, no inverse side)

| component field | Strapi | target (D&P? i18n?) | stored as | keys of the has_one `<target>` on the link / component |
|---|---|---|---|---|
| `navbar.logo` | oneToOne → logo | logo (no, no) | column `navbar.logo_document_id` | `{ document_id: logo_document_id }` |
| `footer.logo` | oneToOne → logo | logo (no, no) | column `footer.logo_document_id` | `{ document_id: logo_document_id }` |
| `social_media_card.logos` | oneToMany → logo | logo (no, no) | link `social_media_card_logo` | `{ document_id: logo_document_id }` |
| `brands_block.logos` | oneToMany → logo | logo (no, no) | link `brands_logo` | `{ document_id: logo_document_id }` |
| `faq_block.faqs` | oneToMany → faq | faq (no, yes) | link `faq_block_faq` | `{ document_id: faq_document_id, locale: locale }` |
| `pricing_block.plans` | oneToMany → plan | plan (yes, yes) | link `pricing_plan` | `{ document_id: plan_document_id, locale: locale, is_list_row: is_list_row }` |
| `related_articles_block.articles` | oneToMany → article | article (yes, yes) | link `related_articles_article` | `{ document_id: article_document_id, locale: locale, is_list_row: is_list_row }` |
| `related_products_block.products` | oneToMany → product | product (yes, yes) | link `related_products_product` | `{ document_id: product_document_id, locale: locale, is_list_row: is_list_row }` |
| `testimonials_block.testimonials` | oneToMany → testimonial | testimonial (yes, yes) | link `testimonials_testimonial` | `{ document_id: testimonial_document_id, locale: locale, is_list_row: is_list_row }` |

`locale` and `is_list_row` on a link are its **entry's** (stamped at insert from the entry the
component belongs to, never changed): a block in a published page reads published articles in
the page's locale; a block in a page draft reads drafts. Logos have neither locale nor versions,
so their keys hold no NULL. The table names are those chunks.md fixed in 2026-12-16.

Strapi's `inv_faq_id` naming in `components_dynamic_zone_faqs_faqs_lnk` is an artefact of its
`faqs` component being named like the content type; ours is `faq_block_faq`.

## Tables

Each link table, like `article_category` (`storage.md`) and like the component tables:

```
id text PK DEFAULT '<table>:' || substr(md5(random()::text), 1, 16)
<source>_id text NOT NULL REFERENCES <source>(id) ON DELETE CASCADE   -- parent column
<target>_document_id text NOT NULL
position integer
updated_at timestamptz, entry_type text, entry_id integer, created_by_id text, locale text,
is_list_row boolean NOT NULL
UNIQUE (<source>_id, <target>_document_id)
INDEX (<source>_id, position); INDEX (<target>_document_id, locale, is_list_row)
```

| link table | parent column | target column | place (`all_places`) |
|---|---|---|---|
| `social_media_card_logo` | `social_media_card_id` | `logo_document_id` | `place("social_media_card_logo", "social_media_card_id", "social_media_card", "logos", "Logos", false)` |
| `brands_logo` | `brands_block_id` | `logo_document_id` | `…, "brands_block", "logos", "Logos", false` |
| `faq_block_faq` | `faq_block_id` | `faq_document_id` | `…, "faq_block", "faqs", "FAQs", false` |
| `pricing_plan` | `pricing_block_id` | `plan_document_id` | `…, "pricing_block", "plans", "Plans", false` |
| `related_articles_article` | `related_articles_block_id` | `article_document_id` | `…, "related_articles_block", "articles", "Articles", false` |
| `related_products_product` | `related_products_block_id` | `product_document_id` | `…, "related_products_block", "products", "Products", false` |
| `testimonials_testimonial` | `testimonials_block_id` | `testimonial_document_id` | `…, "testimonials_block", "testimonials", "Testimonials", false` |

`table/<link>.yaml`: the columns above, has_one `<source>` on the parent column, the target
has_one with the keys of the first table, dotted `<target>.<title column>` (`logo.company`,
`faq.question`, `plan.name`, `article.title`, `product.name`, `testimonial.text`), the
component hooks plus `content::link_validate`. The source component table gets `references:
<field>: { table: <link>, kind: has_many, foreign_key: <source>_id }` and a `<field>_count`
rollup where its desktop page shows a count.

`navbar` and `footer`: column `logo_document_id` (label "Logo"), has_one `logo` with
`keys: { document_id: logo_document_id }`, dotted `logo.company`. It is a component field of
kind `relation` (`single`, `target: "logo"`) in `component_fields`, so `copy_tree`, snapshots
and restore carry it. The component hook checks it as the content hook checks
`product_document_id` ("The chosen entry isn't a logo").

Placement (the components' attribute order in LaunchPad's `src/components/**.json`, checked):
the relation field comes after `heading` and `sub_heading` in each block (`brands`: logos;
`faq`: faqs; `pricing`: plans; `related-articles`: articles; `related-products`: products;
`testimonials`: testimonials); `social-media-card.logos` after `description`, before `span`;
navbar `logo` first, footer `logo` first (before `description`). `form_fields(k)` emits them in that order
(`relation-field.md`).

## Catalogue (`lib/content.rhai`)

- `link_types()` includes the seven tables; `link_target(k)` gives `#{ type, column }`.
- `component_fields(k)`: one `field(<target column>, "relation", <label>)` with `target`,
  `to_many: true` and `single: false`; `navbar`/`footer` add `field("logo_document_id",
  "relation", "Logo")` with `single: true`.
- `all_places()` gains the seven places; `child_places("block")` is unchanged (links hang from
  the block's content row, not the block).
- `component_entity(k)` names their API entities: `social_media_card_logos`, `brands_logos`,
  `faq_block_faqs`, `pricing_plans`, `related_articles_articles`, `related_products_products`,
  `testimonials_testimonials`.
- `datasource/contrapi.yaml`: the seven tables join the owned component list of the editorial
  rule; each in its source entry types' `postgres.listen` lists (page, article, product,
  blog_page, product_page for the block ones; global for navbar/footer).
- `tests/schema.sql` `entry_tree_row`: one `UNION ALL` per link table.

## API (`api/admin.yaml`)

One entity per link table, like the component entities: columns `[id, <source>_id,
<target>_document_id, position, locale, is_list_row, <target>.<title>]`, filter `[<source>_id,
<target>_document_id, locale, is_list_row]`, writable `[<source>_id, <target>_document_id,
position]`. `navbars`, `footers`: += `logo_document_id`, `logo.company`; writable +=
`logo_document_id`.

## Seed (`../seed/`)

- `component_links.json`: 247 links for the seven tables, exported by `export_links.py` from the
  reference Postgres (`components_*_lnk`): ids `<link table>:<Strapi link id>`, the source
  component id in the 04/05 seed format, the target document id, positions 1..n per source in
  Strapi's order. Every target document has a row in its source entry's locale (checked). 16
  French pricing links point at English plan rows in Strapi; stored by document they read the
  French plans.
- `component_logo.json`: the 4 navbars' and 4 footers' `logo_document_id`.
- `make_seed.py` loads them after the component tables and stamps `locale`, `is_list_row`,
  `entry_type`, `entry_id`, `created_by_id`, `updated_at` from the source row and its entry.

## How it is checked

- Scenario `component-links` in `../scenarios/relations.yaml`: connect a plan to a pricing block
  of a page draft, the refusals (wrong type, no French version, already connected, the
  published page), the published page reads the published plan after publish.
- Reads: `run_data_script` on a seeded page's pricing block, draft and published, en and fr.

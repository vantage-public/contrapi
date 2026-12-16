# Dynamic zones: the `block` table, the 24 component tables, rules

How a zone's blocks are stored and ordered, the rules their hooks hold, the catalogue in
`lib/content.rhai`, the API entities, desktop pages and seed. The web editor is `web-zone.md`;
deleting, duplicating and publishing are `entries.md`. Scenarios:
`tests/scenarios/dynamic-zones.yaml` (fixture `tests/fixtures/dynamic-zones.json`).

Builds on chunk 04 (`../../04-components/notes/storage.md`): the same naming rule, common
columns, catalogue and hooks. Read that first; this note says only what 05 adds or changes.

## What Vantage already does

- Owner → blocks and block → its component: plain references both ways (a has_one on each
  parent column, a top-level has_many with `foreign_key:` on the parent). Nothing to build.
- Desktop: a binder page per table; a "Dynamic zone" relation tab on page, article, product,
  blog_page and product_page; the parent columns as dropdowns in Details. Nothing to build.
- Web: has_many collections on the generated models (`page.dynamic_zone`, sorted by
  `position` on the server), `where({ block_id: [...] })` for a batch read, `create()` /
  `$flash()` / `delete()` with rollback on a hook's message. Nothing to build beyond the editor.
- Every rule on every write path (web, desktop, actions, MCP): table `hook:`s calling
  `lib/content.rhai`. 04's generic component hooks cover blocks once the catalogue lists them.
- Writes that must land together (delete and duplicate an entry): the existing `atomic: true`
  actions; 04's `component_tree` / `copy_components` walk any table in the catalogue.
- Live updates: `notify: true` and the `app_notify` trigger every table gets in
  `tests/schema.sql`.

## What LaunchPad uses (schema.json, reference Postgres)

| type | zone field | allowed components (Strapi's order, which the picker keeps) | min / max / required |
|---|---|---|---|
| page | `dynamic_zone` | hero, features, testimonials, how-it-works, brands, pricing, launches, cta, form-next-to-section, faq (10) | none |
| blog_page | `dynamic_zone` | testimonials, related-products, related-articles, pricing, launches, how-it-works, hero, form-next-to-section, features, faq, cta, brands (12) | none |
| product_page | `dynamic_zone` | the same 12, same order | none |
| article | `dynamic_zone` | related-articles, cta (2) | none |
| product | `dynamic_zone` | related-products, cta (2) | none |

- Every zone is localized; one zone per type, always named `dynamic_zone`, label "Dynamic Zone"
  (content-manager store), placed full width: page after slug; article after image; product
  last; blog_page and product_page after heading / sub heading (product_page before featured
  heading). Each type's `seo` follows its zone.
- All 12 block components are category `dynamic-zone`, `mainField` `heading`. Display names as
  Strapi has them: Brands, CTA, FAQ, Features, Form_Next_To_Section, Hero, How_It_Works,
  Launches, Pricing, related_articles, related_products, Testimonials (Q3 on humanising).
- Rows: **85 blocks** (not 89 as `chunks.md` says): page 54 (16 rows, 1 to 8 blocks each, the
  en and fr versions of one page differ: the fr home has no Testimonials), article 11 (one
  related-articles each), product 20 (one related-products each), blog_page and product_page 0.
  By type: related-products 20, cta 12, related-articles 11, brands 8, pricing 8, hero,
  features, faq, how-it-works, launches, form-next-to-section 4 each, testimonials 2. Every
  block component row is owned exactly once; orders are 1..n per zone with no gaps.

## What the original stores

- The zone is rows of the owner's polymorphic join table `<owner>_cmps` with
  `field = 'dynamic_zone'`, `component_type` (`dynamic-zone.hero`), `cmp_id` and a `double`
  `order` that runs 1..n across the zone's types. The block's content is a row in
  `components_dynamic_zone_<plural>`; `cmp_id` points at it with no FK. Nested components hang
  off the block's row through `components_dynamic_zone_<plural>_cmps` the same way.
- Server (`document-service/components.ts`): every save resends the whole zone as a list of
  `{ __component, id?, …fields }`; `createComponents` / `updateComponents` create or update each
  item, delete the ones missing (`deleteOldDZComponents`), and rewrite the join rows with the new
  order.
- Validation (`entity-validator/index.ts:createDzValidator`): an item's `__component` must be
  **any registered component** (`oneOf(Object.keys(strapi.components))`), not one of the zone's
  allowed list. The allowed list is applied only by the admin's picker. From the source: the
  reference admin is not signed in, so the REST check wasn't tried (Q1).
- Admin (`FormInputs/DynamicZone`): `min` / `max` / `required` of the zone are checked in the
  form (`utils/validation.ts`) and by the picker's "maximum number of fields" toast; LaunchPad
  sets none.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| Polymorphic `<owner>_cmps` rows: `cmp_id` with no FK, the target table named by a string | `block` with a real FK per owner; the block's content row points at its block with a real FK |
| One join table per owner type, one per nested level, all the same shape | One `block` table for every zone; nested components use 04's parent columns |
| The allowed components checked only in the picker; the API accepts any component in any zone | A hook on `block` refuses a component the owner's zone doesn't list, for every writer |
| Whole-zone saves: every save resends every block; the server diffs, deletes and recreates | A block is a record; a reorder patches only the moved blocks' `position`; untouched blocks aren't written |
| `double` order | Integer `position` 1..n per zone |
| Display names with underscores and lower case (`Form_Next_To_Section`, `related_articles`) | Humanised labels (Q3) |

## Our design

### The choice: where the order lives and how a block reaches its row

The order must interleave several types in one zone (Hero 1, Features 2, CTA 3), so it can't
live in each component table's own `position`: twelve tables can't share one numbering without
a row that is common to all of them. That common row is `block`. Four ways were weighed:

| | shape | for | against |
|---|---|---|---|
| A | `block` with one nullable FK column per block type (`hero_block_id` … 12 columns), exactly one set; the component rows have no parent column | the block "references" its row; has_one gives dotted columns | the component row doesn't know its owner, so 04's walk (row → parent → entry) needs 12 reverse lookups; component inserted before its block (an orphan in between); deleting a block doesn't cascade to its row (FK points the wrong way); one row could sit in two blocks (needs 12 UNIQUE indexes); a 13th block type means a new column on `block` |
| **B** | `block` (owner columns, `position`, `component`); each `*_block` table has `block_id` → `block` | it **is** 04's rule: one nullable parent column per place, here one place (`block_id`); the walk, `with_position`, single-place check, `component_tree`, `copy_components`, delete order and `ON DELETE CASCADE` all work unchanged; one row per block by UNIQUE; a new block type is a new table only | `block.component` names the table to look in (needed to list a zone in one read and to check the allowed list before the row exists); the hook keeps it and the row's table in step |
| C | no `block`; each `*_block` row has the owner columns and a shared `position` | one table fewer | a zone is 12 reads (or a UNION); positions across 12 tables can't be kept unique or contiguous; a reorder touches several tables; the type of a block is "whichever table has it" |
| D | one wide `block` table with every block type's fields | one read per zone | not "table per component", which the user chose; nested components would hang off a table of 12 shapes |

**We take B.** The block row references its component the Vantage way: the component row holds
the parent column, as every 04 component does, and `block` has one has_many per block type
(only the one its `component` names has a row). `component` is not a value stored twice: it is
the block's own fact (what the editor picked), written once on insert and never changed (hook),
and the hook refuses a component row in another table. A block without its component row yet
(the web inserts the block, then its row) reads as that component with empty fields
(`web-zone.md`).

### `block` (new table)

| column | type | notes |
|---|---|---|
| `id` | text, `flags: [id, auto]` | DB default `'block:' \|\| substr(md5(random()::text), 1, 16)`, as 04 |
| `page_id`, `article_id`, `product_id`, `blog_page_id`, `product_page_id` | int, nullable | `REFERENCES <type>(id) ON DELETE CASCADE`; index `(<column>, position)`; labels "Page", "Article", "Product", "Blog page", "Product page" |
| `position` | int NOT NULL | 1..n per zone, across types. **No UNIQUE** on `(owner, position)`: a reorder passes through duplicates |
| `component` | text NOT NULL, `enum:` the 12 keys | label "Component"; `flags: [title]` |
| `updated_at` | timestamptz | as 04 (06's "Modified" reads it, 04 Q3) |

Relations: has_one per owner column (named `page`, `article`, `product`, `blog_page`,
`product_page`); top-level has_many per block type, named after its table key:
`hero_block: { table: hero_block, kind: has_many, foreign_key: block_id }`, … (12).

On the owners (`table/page.yaml`, `article`, `product`, `blog_page`, `product_page`): top-level
`dynamic_zone: { table: block, kind: has_many, foreign_key: <type>_id }`, sorted by `position`.

### The 24 tables (fields as in 04's `storage.md`, "The tables")

All have 04's common columns (`id` text auto, parent columns, `position`, `updated_at`) and
04's five hooks. Parent columns:

| table | parent column(s) → parent | single / repeatable |
|---|---|---|
| 12 `*_block`: `hero_block`, `cta_block`, `features_block`, `faq_block`, `brands_block`, `pricing_block`, `launches_block`, `how_it_works_block`, `testimonials_block`, `related_articles_block`, `related_products_block`, `form_section_block` | `block_id` → block (text, **NOT NULL**, `UNIQUE`, FK `ON DELETE CASCADE`) | single |
| `globe_card`, `ray_card`, `graph_card`, `social_media_card` | `features_block_id` | single (UNIQUE partial) |
| `step` | `how_it_works_block_id` | repeatable |
| `launch` | `launches_block_id` | repeatable |
| `form`, `section` | `form_section_block_id` | single |
| `social_icon_link` | `form_section_block_id` | repeatable |
| `form_input` | `form_id` | repeatable |
| `graph_top_item` | `graph_card_id` | repeatable |
| `ray_items` | `ray_card_before_ray_items_id`, `ray_card_after_ray_items_id` | single each |

And 05's columns on 04's tables (nullable, FK `ON DELETE CASCADE`, index with `position`):
`button.hero_block_id`, `button.cta_block_id` (repeatable "CTAs"), `person.section_id`
(repeatable "Users"), `link.social_icon_link_id` (repeatable "Link").

Fields that wait, shown as placeholders: `brands_block.logos`, `social_media_card.logos`,
`faq_block.faqs`, `pricing_block.plans`, `related_articles_block.articles`,
`related_products_block.products`, `testimonials_block.testimonials` ("Relation, waits for
03"); `social_icon_link.image`, `person.image` ("Media, waits for 08"). So Brands, FAQ,
Pricing, Related articles, Related products and Testimonials blocks edit their heading and sub
heading only until 03.

### The catalogue (`lib/content.rhai`, extend; names binding)

- `block_components()`: the 12 keys; `is_block_component(k)`.
- `zone_components(type)`: the allowed keys of a type's zone in Strapi's order (table above),
  `[]` for a type without one; `has_zone(type)`.
- `component_types()` gains `block` and the 24 tables (so `walk_tables()`, hooks and the two
  actions reach them).
- `component_label(k)`: Hero, CTA, Features, FAQ, Brands, Pricing, Launches, How it works,
  Testimonials, Related articles, Related products, Form next to section (Q3); Globe card, Ray
  card, Graph card, Social media card, Step, Launch, Form, Section, Social icon link, Input, Top
  item, Ray items; `block` → "Block".
- `component_entity(k)`, `main_field(k)` (`heading` for the 12; cards `title`; step `title`;
  launch `mission_number`; form_input `name`; graph_top_item `number`; ray_items `item_1`;
  section `heading`; form and social_icon_link none), `component_icon(k)` (a Lucide name per
  block, from Strapi's icons: hero `LayoutTemplate`, cta `MousePointerClick`, features / brands
  / related_articles `List`, faq / how_it_works `CircleHelp`, pricing `ShoppingCart`, launches
  `Rocket`, testimonials `Smile`, related_products `Layers`, form_section `BookOpen`).
- `component_fields(k)` for the 24 (04's storage.md table).
- `all_places()` gains, in each parent's edit-layout order:
  - the five zones: `place("block", "<type>_id", "<type>", "dynamic_zone", "Dynamic zone",
    false)`, placed before that type's `seo` place;
  - one place per block type: `place(k, "block_id", "block", k, component_label(k), true)`;
  - the nested places of the table above, with field labels CTAs, Steps, Launches, Globe card,
    Ray card, Graph card, Social media card, Form, Section, Social media icon links, Inputs,
    Users, Link, Top items, Before ray items, After ray items (layout order: hero's CTAs first;
    features: globe, ray, graph, social media card; form next to section: form, section, social
    media icon links).
- `child_places_of(k, row)`: `child_places(k)`, except for `block`, where only the place of
  `row.component` (one read instead of twelve). `component_tree` and
  `component_delete_refusal` use it.
- `copy_columns(k)`: the fields `copy_components` copies: `component_fields(k)` names, plus
  `component` for `block`.
- `form_fields(t)`: a zone place gives one field of kind `dynamic_zone` (`web-zone.md`), not
  kind `component`.

### Hooks

Every new table gets 04's five hook bodies with its own key. `block` gets the same five; the
library adds, in `component_validate` / `component_moved` (messages binding):

- `block`, after rule 1 (exactly one owner):
  1. `record.component` empty → `Pick one component`;
  2. not in `zone_components(<owner type>)` → `<component label> isn't one of this dynamic
     zone's components` (an unknown key or a non-block component too: `Perk isn't …`);
  3. then 04's rules 3-5 (walk, published row, owner).
- `block`, `before_patch` and `validate` on update: `component` changed →
  `A block's component can't change; remove it and add another`. An owner column changed: 04's
  `A component can't move; remove it and add a new one`.
- A `*_block` row (its place's parent is `block`), after rule 1: the block's `component` isn't
  this table → `This block holds a <block's component label>, not a <this label>`; then rule 2
  (`Hero is already there; edit it instead`) and rules 3-6.
- `before_delete` of a block: 04's rule, through `child_places_of`: `Remove its <component
  label, lower case> first` ("Remove its features first").
- The walk (04's `entry_of`) now continues through `block`: link → social_icon_link →
  form_section_block → block → blog_page is four hops. A block's content is draft or published
  with its entry; nothing in a block is required, so rule 6 refuses only max length and enums.
- The hooks build `h` from `walk_tables()`, now 44 table handles per write: check with
  `query_stats` that building them reads nothing; if it does, build only the chain the walk
  needs.

### API (`api/admin.yaml`)

- `blocks` over `block`: `columns` id, the five owner columns, `position`, `component`,
  `updated_at`; `filter` the owner columns and `component`; `writable` the owner columns,
  `position`, `component` (the hooks refuse moves and type changes); `default_sort: position`.
- One entity per new component table, as 04's: `hero_blocks`, `cta_blocks`, `features_blocks`,
  `faq_blocks`, `brands_blocks`, `pricing_blocks`, `launches_blocks`, `how_it_works_blocks`,
  `testimonials_blocks`, `related_articles_blocks`, `related_products_blocks`,
  `form_section_blocks`, `globe_cards`, `ray_cards`, `graph_cards`, `social_media_cards`,
  `steps`, `launches`, `forms`, `sections`, `social_icon_links`, `form_inputs`,
  `graph_top_items`, `ray_items`. `filter` includes `block_id` (batch reads) and every parent
  column. Watch for the generated-name clash rule (`vantage-api`, "reserved"); none expected.
- `buttons`, `people`, `links` gain the 05 parent columns in `columns`, `filter`, `writable`.

### Desktop

Binder pages for `block` and the 24 tables under the "Components" menu group (block first,
labelled "Blocks"). The owner pages get a "Dynamic zone" tab (a block grid). A block's page has
12 tabs, one per block type, of which one has a row: plain admin, accepted.

### Schema (`tests/schema.sql`)

`block` and the 24 tables with the `app_notify` trigger; the 05 columns on `button`, `person`,
`link`; FKs and indexes as above. Create `block` before the `*_block` tables, those before
cards, form, section, social_icon_link, step, launch, and those before their children.

## Seed

- `../seed/block.json` (85 rows): `id` `block:` + a 16-digit number (in owner type, owner id,
  position order), the owner column = the Strapi row id (chunk 01 kept them), `position` 1..n per
  zone, `component` our key.
- `../seed/<k>.json` for the 12 `*_block` tables: 04's rows with `block_id` filled; these
  replace `../../04-components/seed/<k>.json` for 05's import.
- The other 12 tables (cards, step, launch, form, section, social_icon_link, form_input,
  graph_top_item, ray_items) and the 05 parent columns of button (32 rows), person (24 rows) and
  link (none: Strapi's social icon links have no links) load from
  `../../04-components/seed/`, which already has them filled.
- `tests/make_seed.py`: load order block → the 12 `*_block` → cards, form, section,
  social_icon_link, step, launch → form_input, graph_top_item, ray_items → the 05 rows of
  button, person, link.

## How it is checked

- Reads: `run_data_script`: `table("page").where("id", 1).ref("dynamic_zone").list()` gives 8
  blocks hero … cta in `position` order; `table("block").where("id", <hero block>).ref("hero_block").list()`
  one row; `.ref("ctas")` on it, 2 buttons. `preview_query` on `page.dynamic_zone`.
- Writes and refusals: `tests/scenarios/dynamic-zones.yaml`.
- API: a client `create()` on `blocks` with `component: "hero_block"` under an article is
  refused with the hook's message; `hero_blocks.where({ block_id: [...] })` returns the rows.
- Desktop: the Page page shows a Dynamic zone tab with the blocks in order.

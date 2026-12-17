# Components: tables, parent columns, rules

Every component table, its fields and the columns that tie it to its parent; the rules its hooks
hold; the relations, API entities and desktop pages over it; the seed. The web form is
`web-form.md`; deleting and duplicating entries are in `entries.md`. Scenarios:
`tests/scenarios/components.yaml`.

## What Vantage already does

- Parent → children both ways: a has_one `references:` on each parent column, a top-level
  has_many on the parent with `foreign_key:` that column. Nothing to build; we declare them.
- Desktop: each component table is a plain binder page; each parent page shows one read-only
  relation tab per component field (Seo, Navbar, Perks, Additional perks…) and an "Open …" row
  entry; the parent column is a searchable dropdown in Details. Nothing to build.
- Web: each has_many is a live `LazyCollection` on the parent model (`plan.perks`,
  `navbar.left_navbar_items`); writes are `create()` / a draft's `$flash()` / `delete()`,
  optimistic, rolled back with the hook's message. Nothing to build beyond the form.
- Rules on every write path: table `hook:`s, helpers in `lib/content.rhai`. We write the rules.
- Several writes landing together (delete and duplicate an entry): `atomic: true` actions. We
  extend the two that exist.
- Live updates: `notify: true` on the datasource covers the new tables once they have the
  notify trigger chunk 01 gives every table (`tests/schema.sql`).

## Where each component is used (LaunchPad `schema.json`, reference Postgres)

Every component field is localized in LaunchPad, so a component belongs to one row (one locale,
one version). The draft row and the published row each own their own component rows (16 plan
rows → 16 CTA buttons); a published row's components are copies made by publishing.

| component (Strapi) | our table | places (parent table . field → our parent column) | single / repeatable | chunk that builds the place |
|---|---|---|---|---|
| shared.seo | `seo` | article.seo → `article_id`; blog_page.seo → `blog_page_id`; global.seo → `global_id`; page.seo → `page_id`; product_page.seo → `product_page_id` | single | 04 |
| global.navbar | `navbar` | global.navbar → `global_id` | single | 04 |
| global.footer | `footer` | global.footer → `global_id` | single | 04 |
| shared.link | `link` | navbar.left_navbar_items → `navbar_left_navbar_items_id`; navbar.right_navbar_items → `navbar_right_navbar_items_id`; footer.internal_links → `footer_internal_links_id`; footer.policy_links → `footer_policy_links_id`; footer.social_media_links → `footer_social_media_links_id`; social_icon_link.link → `social_icon_link_id` | all repeatable | 04, except `social_icon_link_id` (05) |
| shared.button | `button` | plan.CTA → `plan_id` (single); cta_block.CTAs → `cta_block_id`; hero_block.CTAs → `hero_block_id` (repeatable) | mixed | 04 `plan_id`; 05 the other two |
| shared.perks | `perk` | plan.perks → `plan_perks_id`; plan.additional_perks → `plan_additional_perks_id`; product.perks → `product_id` | repeatable | 04 |
| shared.user | `person` | testimonial.user → `testimonial_id` (single); section.users → `section_id` (repeatable) | mixed | 04 `testimonial_id`; 05 `section_id` |
| shared.steps | `step` | how_it_works_block.steps → `how_it_works_block_id` | repeatable | 05 |
| shared.launches | `launch` | launches_block.launches → `launches_block_id` | repeatable | 05 |
| shared.form | `form` | form_section_block.form → `form_section_block_id` | single | 05 |
| shared.section | `section` | form_section_block.section → `form_section_block_id` | single | 05 |
| shared.social-media-icon-links | `social_icon_link` | form_section_block.social_media_icon_links → `form_section_block_id` | repeatable | 05 |
| items.input | `form_input` | form.inputs → `form_id` | repeatable | 05 |
| items.graph-card-top-items | `graph_top_item` | graph_card.top_items → `graph_card_id` | repeatable | 05 |
| items.ray-items | `ray_items` | ray_card.before_ray_items → `ray_card_before_ray_items_id`; ray_card.after_ray_items → `ray_card_after_ray_items_id` | single | 05 |
| cards.globe-card / graph-card / ray-card / social-media-card | `globe_card`, `graph_card`, `ray_card`, `social_media_card` | features_block.<field> → `features_block_id` | single | 05 |
| dynamic-zone.* (12) | `hero_block`, `cta_block`, `features_block`, `faq_block`, `brands_block`, `pricing_block`, `launches_block`, `how_it_works_block`, `testimonials_block`, `related_articles_block`, `related_products_block`, `form_section_block` | a dynamic zone (05's `block` table) | zone item | 05 |
| items.left-navbar-items | (none) | used nowhere, 0 rows | | Q2 |

**Only inside dynamic zones** (fields designed here, their parent linking, web editing, owner
walk, delete and duplicate in 05): the 12 `*_block` tables, the four cards, `graph_top_item`,
`ray_items`, `form`, `section`, `social_icon_link`, `form_input`, `step`, `launch`; and the
dynamic-zone places of `button` (`cta_block_id`, `hero_block_id`), `person` (`section_id`) and
`link` (`social_icon_link_id`). Chunk 04 builds the seven tables that have a 04 place (`seo`,
`navbar`, `footer`, `link`, `button`, `perk`, `person`) with their 04 parent columns; 05 builds
the other 24 from this note and adds the dynamic-zone columns to `link`, `button` and `person`
with the same rule.

**Fields that wait** (listed, no storage here):

| field | kind | waits for |
|---|---|---|
| navbar.logo, footer.logo | to-one → logo | 03 |
| social_media_card.logos, brands_block.logos | to-many → logo | 03 |
| faq_block.faqs, pricing_block.plans, related_articles_block.articles, related_products_block.products, testimonials_block.testimonials | to-many → content type | 03 |
| seo.meta_image, person.image, social_icon_link.image | single media | 08 |

## What the original stores (reference Postgres, read-only)

- One table per component type, `components_<category>_<plural>` (31 with rows, plus the unused
  `components_items_left_navbar_items`), holding only the component's own scalar fields and an
  integer `id`. No parent column, no locale, no status, no timestamps.
- The tie to the parent is a polymorphic join table per **parent** type, `<parent>_cmps`
  (`entity_id`, `cmp_id`, `component_type`, `field`, `order` double), FK only on `entity_id`
  (`ON DELETE CASCADE`); `cmp_id` points at whichever table `component_type` names, with no FK,
  so nothing in the database stops an orphan or a row owned twice. Nested components have their
  own `components_<…>_cmps` tables the same way.
- `order`: NULL for single components, 1..n for repeatable ones (the dynamic zone's order in
  `pages_cmps` runs 1..8 across the zone).
- Checked on the seed: every component row has exactly one owner (cmps rows = distinct `cmp_id`
  per type: seo 24, link 76, button 48, perk 168, user 38, …), no NULL `entity_id`, no orphans.
  Articles have no `seo` (0 of 11 rows). `social_icon_link` rows have no links (0 cmps rows).
- `document-service/components.ts:updateComponents` / `writeComponentUpdates`: on every save the
  whole document arrives; for each component field it loads the stored components, refuses ids
  that aren't the entity's ("Some of the provided components in … are not related to the
  entity"), refuses an id twice in a list, deletes the ones missing from the payload
  (`deleteOldComponents`), updates or creates the rest, and rewrites the join rows when the
  list or order changed. `entries.ts:delete` loads and deletes the whole component tree.
  Publishing deletes the published row and clones the draft with fresh component copies
  (`repository.ts` publish).
- Admin validation (`content-manager/admin/src/utils/validation.ts:createYupSchema`): component
  fields are validated with the component's own attributes; a single component that is absent
  is `nullable` (its inner `required` fields don't apply); `required`, `minLength` and repeatable
  `min` are skipped when saving a draft (`status: 'draft'`); `maxLength` always applies.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| Polymorphic `*_cmps` join tables: `cmp_id` with no FK, the target table named by a string, parent found only through the join | The component row holds its parent: one nullable column per place, a real FK each, a plain Vantage reference both ways |
| A string `field` column telling which of the parent's fields the component fills | Which column is set says it (`plan_perks_id` vs `plan_additional_perks_id`) |
| `double` order, NULL for singles, server-computed from the payload | Integer `position` 1..n per list; 1 for single places; a reorder patches only moved rows |
| Whole-document saves: every save resends every component, the server diffs, deletes and recreates (`writeComponentUpdates`) | Each changed component row is its own record write; untouched rows aren't written (web-form.md) |
| "Not related to the entity" / "appears more than once" checks on a payload | Nothing to check: a write names one row; a row can't move to another parent (hook) |
| Nothing stops a component owned twice or orphaned | Exactly one parent column set (hook), FKs, UNIQUE per single place |
| Publishing deletes and re-inserts the published row and its components (new ids) | 06 copies the draft's components onto the published row, which keeps its id (06 decides the details) |
| Field names `Title`, `Description` (social_media_card), `URL`, camelCase `metaTitle` | snake_case columns: `title`, `description`, `url`, `meta_title` |
| Container components with only an id (`navbar`, `form`, `social_icon_link`) | Kept: they are the parents their children hang from (and will hold `logo` / `image` after 03 / 08) |

## Our design

### Naming

- Table: the component's name, singular, without its Strapi category; dynamic-zone components
  get `_block` (`faq_block`, because `faq`, `testimonial` are content tables; 03 already names
  `faq_block_faq`). `shared.user` → `person` (`user` is reserved in Postgres).
- Parent column: `<parent table>_id` when the parent has one field of that component type,
  `<parent table>_<field>_id` when it has several (`plan_perks_id`, `plan_additional_perks_id`,
  `navbar_left_navbar_items_id`). Note: the decision's examples `hero_id` / `cta_id` become
  `hero_block_id` / `cta_block_id` under this rule (05).
- Relation names: on the component, has_one named after the column without `_id` (`plan_perks`);
  on the parent, has_many named after the Strapi field (`seo`, `navbar`, `footer`, `cta`,
  `perks`, `additional_perks`, `user`, `left_navbar_items`, `right_navbar_items`,
  `internal_links`, `policy_links`, `social_media_links`).

### Columns every component table has

| column | type | notes |
|---|---|---|
| `id` | text, `flags: [id, auto]` | DB default `'<table>:' \|\| substr(md5(random()::text), 1, 16)` (not UUID-shaped: FEEDBACK.md, UUID strings bind as binary); a client `create()` sends a server-minted `<table>:<16 hex>`, which fits (03's `article_category` does the same; check it first) |
| parent columns | int (content parent) or text (component parent), nullable | `REFERENCES <parent>(id) ON DELETE CASCADE`, indexed with `position` |
| `position` | int NOT NULL, label "Position" | 1 for single places |
| `updated_at` | timestamptz, label "Updated" | stamped by `normalise` on insert and when a field changes (06's "Modified", Q3) |

Postgres: `UNIQUE (<column>)` (partial, `WHERE <column> IS NOT NULL`) for each **single** place
(`seo.article_id` … `navbar.global_id`, `footer.global_id`, `button.plan_id`,
`person.testimonial_id`); index `(<column>, position)` for each repeatable place. No CHECK for
"exactly one parent" (the hook owns the rule). The id in the seed is `<table>:` + the Strapi id
padded to 16 digits (`perk:0000000000000001`).

### The tables (fields beyond the common columns; labels humanised as chunk 02 does)

Kinds: `string` (one line, max 255 unless said), `text` (multi-line), `enum` (values listed;
Strapi's "Choose here" select), `json` (02's `JsonEditor`, stored as JSON text like
`article.content`). No field in LaunchPad's components is `required` except seo's two, and none
has `min` / `max`; no component **field** is required or has `min` / `max` (Q4).

| table | title column (Strapi `mainField`, the collapsed header) | fields |
|---|---|---|
| `seo` | `meta_title` | `meta_title` string **required, max 60** "Meta title"; `meta_description` string **required, min 50** "Meta description"; `keywords` text; `meta_robots` string; `structured_data` json "Structured data"; `meta_viewport` string; `canonical_url` string "Canonical URL"; (`meta_image` 08) |
| `navbar` | none (id) | (`logo` 03); children `left_navbar_items`, `right_navbar_items` (link) |
| `footer` | `description` | `description` string; `copyright` string; `designed_developed_by` string "Designed and developed by"; `built_with` string; (`logo` 03); children `internal_links`, `policy_links`, `social_media_links` (link) |
| `link` | `text` | `text` string; `url` string "URL"; `target` enum `_blank`, `_self`, `_parent`, `_top` |
| `button` | `text` | `text` string; `url` string "URL"; `target` enum as link; `variant` enum `simple`, `outline`, `primary`, `muted`, default `primary` (on insert) |
| `perk` | `text` | `text` string |
| `person` | `firstname` | `firstname` string "First name"; `lastname` string "Last name"; `job` string; (`image` 08) |
| `step` | `title` | `title` string; `description` string |
| `launch` | `mission_number` | `mission_number` string "Mission number"; `title` string; `description` string |
| `form` | none | children `inputs` (form_input) |
| `section` | `heading` | `heading`, `sub_heading` string; children `users` (person) |
| `social_icon_link` | none | (`image` 08); children `link` (link) |
| `form_input` | `name` | `type` enum (text, email, password, submit, textarea, button, checkbox, color, date, datetime-local, file, hidden, image, month, number, radio, range, reset, search, tel, time, url, week), default `text`; `name` string; `placeholder` string |
| `graph_top_item` | `number` | `number` string; `text` string |
| `ray_items` | `item_1` | `item_1`, `item_2`, `item_3` string ("Item 1"…) |
| `globe_card`, `ray_card` | `title` | `title`, `description` string; `span` enum `one`, `two`, `three`; ray_card children `before_ray_items`, `after_ray_items` |
| `graph_card` | `title` | `title`, `description`, `highlighted_text` string; `span` enum; children `top_items` |
| `social_media_card` | `title` | `title`, `description` string; `span` enum; (`logos` 03) |
| 12 `*_block` | `heading` | `heading`, `sub_heading` string; their children and relations as listed above (05, 03) |

Strapi's `regex: "[^,]+"` on seo `keywords` / `meta_robots` accepts any non-empty text without
being only commas; not built (it refuses nothing a person would type). Say so if asked.

### The component catalogue (`lib/content.rhai`, one list as `fields(t)`)

- `component_types()`: the built component table keys (seven in 04); `is_component(k)`.
- `component_label(k)`: "SEO", "Navbar", "Footer", "Link", "Button", "Perk", "Person", …
- `component_fields(k)`: the fields above in `field(...)` form plus `values` (enum) and kind
  `json`; `main_field(k)`.
- `places(k)`: `#{ column, parent, field, label, single }` per place of a component table
  (built ones only: 04 lists the 04 places, 05 appends its own).
- `child_places(parent)`: the reverse, for a content type or a component: `#{ table, column,
  field, label, single }` per component field, in the edit layout's order. `fields(type)` of
  chunk 02 gains entries of kind `component` from it (for `describe_fields`, web-form.md).
- `component_check(k, record, draft)`: the first broken field rule as a message, or `()`;
  same messages as 02's `check()` (`Meta title is required`, `Meta title can have at most 60
  characters (this has 61)`, `Meta description needs at least 50 characters (this has 12)`),
  plus `Target must be one of _blank, _self, _parent, _top` and `Structured data isn't valid
  JSON`. `required` and `min_length` only when `draft` is false.
- `component_normalise(k, record, stored, op, now)`: default enum values on insert, stamp
  `updated_at` on insert and when a field changed.

### Hooks (every component table; one identical body with its own key; messages binding)

The walk to the entry: from the row, take the one set parent column (`places`), read the parent
row (`table(parent).get(id)`), repeat until the parent is a content type (`content::is_type`).
That row is **the entry row**: its owner (`created_by_id`), its type, its `published_at`. A walk
that reaches a `*_block` row stops there in 04 (05 continues it through `block`). First thing to
check: `table(<name in a variable>)` inside a hook.

- `normalise`: `content::component_normalise(...)`.
- `before_insert`: `position` not given → the largest `position` in that list + 1 (1 when empty).
- `before_patch`: a parent column in the patch → `A component can't move; remove it and add a
  new one`.
- `validate` (insert, update, patch), in this order:
  1. not exactly one parent column set → `A <component label> must belong to exactly one entry
     or component` (e.g. "A Perk must belong …");
  2. insert into a single place that already has a row → `<field label> is already there; edit
     it instead` ("SEO is already there; edit it instead"); the UNIQUE index backs it;
  3. the walk finds no parent row → `The entry this belongs to no longer exists`;
  4. the entry row is the published row of a draft & publish type (`published_at` set) → `The
     published version can't be edited; edit the draft and publish it` (02's words; for every
     writer, desktop included; 06 decides how publishing gets through, as for 03's links);
  5. `session != ()` and `!content::may_change(session.role, session.user_id, [entry row])` →
     `You may only change your own entries` (a component belongs to its entry's owner);
  6. `component_check(k, record, draft)` with `draft` = the entry's type has draft & publish
     and the entry row is the draft. So required fields inside a component are free on a
     draft and enforced on blog_page / product_page (no draft & publish) and on publish (06).
- `before_delete`:
  - the row still has children in any of its child places → `Remove its <field label,
    lower case> first` ("Remove its left navbar items first"); the web deletes children first;
  - the walk finds no parent row: allowed (cleanup after the entry was deleted, `entries.md`);
  - otherwise rules 4 and 5.

Required-inside on an **absent** single component: nothing (Strapi's `nullable`). A required
**component field** (no LaunchPad field is) would be an entry-level check at publish (06), not a
hook: a hook sees one row. Repeatable `min` / `max` likewise (Q4).

### Content tables (`table/<type>.yaml`, add)

Top-level `references:` per component field: article/blog_page/global/page/product_page `seo:
{ table: seo, kind: has_many, foreign_key: <type>_id }`; global `navbar`, `footer`; plan `cta`
(button, `plan_id`), `perks` (perk, `plan_perks_id`), `additional_perks` (perk,
`plan_additional_perks_id`); product `perks` (perk, `product_id`); testimonial `user` (person,
`testimonial_id`). On `navbar`: `left_navbar_items`, `right_navbar_items`; on `footer`:
`internal_links`, `policy_links`, `social_media_links` (link). Each `default_sort` / web sort
`position`. Optional rollup counts for the list are not needed (Strapi shows none).

### API (`api/admin.yaml`)

One entity per 04 component table: `seos`, `navbars`, `footers`, `links`, `buttons`, `perks`,
`people` (check the generated names don't clash: `vantage-api` "reserved"):

- `columns`: `id`, the fields, the parent columns, `position`, `updated_at`;
- `filter`: the parent columns (so `plan.perks` etc. open through the has_many);
- `writable`: the fields, the parent columns, `position` (a parent column can be set on insert
  only: the hook refuses a move);
- `default_sort: position`; no `deny:` (each write is a record write the hooks judge, as 02's
  saves are).

The 05 tables get their entities in 05. `describe_fields` sends components (web-form.md).

### Desktop

A binder page per component table under a "Components" menu group (seven in 04, the rest in
05; plain), and the relation tabs on the content pages. No custom views.

## How it is checked

- Reads: `run_data_script`, e.g. `table("plan").where("id", 1).ref("perks").list()` in position
  order (4 perks), `table("global").where("id", 1).ref("navbar").list()`, then `.ref` to
  `left_navbar_items` (5 links). `preview_query` on one has_many to see the join column.
- Writes and refusals: `tests/scenarios/components.yaml`.
- Over the API: a client `create()` on `perks` through `plans.perks` (the minted text id lands),
  a client write to a published row's perk refused with the hook's message.
- Desktop: the Plan page shows Cta, Perks and Additional perks tabs.

## Seed

`../seed/<table>.json`, 31 files exported from the reference Postgres (`left_navbar_item` has no
rows, no file): our column names, `id` = `<table>:` + Strapi id padded to 16 digits, parent
columns as above (content parents = Strapi row ids, which chunk 01 kept; component parents =
the parent's seed id), `position` = the Strapi order renumbered 1..n per list, 1 for singles.
Rows: seo 24, navbar 4, footer 4, link 76, button 48, perk 168, person 38; 05's: step 16,
launch 12, form 4, section 4, social_icon_link 4, form_input 20, graph_top_item 8, ray_items 8,
cards 4 each, blocks 89 in all. The 05-only parent columns (`cta_block_id`, `section_id`, …)
are already filled in the JSON. 04's seed import loads the seven 04 tables, only the rows with a
04 parent column set (button 16 of 48, person 14 of 38; every seo, navbar, footer, link and
perk row) and only the columns 04 declares; 05 loads the rest. `structured_data` is NULL everywhere; `target` is NULL on most links and buttons;
4 buttons have no `variant`. `tests/make_seed.py` reads this folder next.

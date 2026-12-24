# Trial: a version key Postgres computes (plan -> product only)

Asked by the architect, agreed with Romans, 2026-12-24. Branch `relations-generated-key`; no
release, no merge. Stops after plan -> product, before the other relations.

## What was built

- `is_list_row` on `plan` and `product` is `GENERATED ALWAYS AS (published_at IS NULL) STORED`
  (`tests/schema.sql`, end), same name and values as the old `expr:` column. The table YAML has
  `is_list_row: { type: bool, flags: [calculated] }`. No hook, no CHECK.
- `product (document_id, locale, is_list_row)` unique index; `plan.product_document_id` and
  `plan.product_position`, indexed on `(product_document_id, locale, is_list_row,
  product_position)`. The seed's 16 links (`seed/plan.product.json`) go in through
  `tests/make_seed.py`.
- `plan.product`: has_one, `keys: { document_id: product_document_id, locale: locale,
  is_list_row: is_list_row }`, dotted `product.name`. `product.plans`: has_many with the
  reverse keys, `plans_count` rollup. Both `listen` on the other table.
- `lib/content.rhai`: `fields("plan")` gains `relation_field("product_document_id", "Product",
  "product")`, so publish, discard, duplicate, history and both translation paths copy it with no
  code of their own, and a change makes the entry Modified. `relation_problem` refuses a
  document that isn't a product, and a product with no row in the plan's locale (the plan hook
  passes `product: table("product")`).
- `lib/strapi.rhai` skips kind `relation` fields: the REST API still answers `product` null.
- `api/admin.yaml`: plans gain `product_document_id` (writable, filterable), `product_position`
  (writable), `product.name`, `is_list_row`; products gain `plans_count`, `is_list_row`.
  `web/admin/src/vantage.gen.ts` regenerated: `Plans.product` (LazyReference), `Products.plans`
  (LazyCollection).
- `tests/scenarios/product-relations.yaml` + `tests/fixtures/product-relations.json`.

Not built (out of the trial): the web relation field (the edit form keeps its "Product"
placeholder), `product_position` defaults (last in the list), clean-up when a product is
deleted, `category.product` and the other relations.

## Results

### 1. Reads (live Postgres, seed data)

- `product.name` right on all 16 plans; `plans_count` right on all 20 products (2 per version of
  Mission Control Plus and Payload Manager Pro, 0 elsewhere). `preview_query` shows all three
  keys in the dotted column's subquery, `is_list_row` read as a plain column.
- `.ref("product")` from plans 1, 11, 9, 14 gives product rows 4 (en draft), 14 (en published),
  13 (fr draft), 20 (fr published). `.ref("plans")` from products 4, 14, 13, 20 gives only plans
  of the same locale and version.
- The admin API's `/v1/schema` carries both relations with the three keys and marks
  `is_list_row` read-only. Through `@vantage-ui/client` 0.13.1 signed in as Edna (editor):
  all 16 plans load the product of the same locale and version (0 mismatches); every product's
  `plans` collection holds only its own version's plans; `patch({ product_document_id })` works
  and reads back the new name; `patch({ is_list_row })` is refused ("column `is_list_row` of
  `plans` isn't writable"). Probe: `../experiments/client/probe.ts`.
- `where("is_list_row", true)` counts unchanged: 8 plan list rows, 10 product list rows.

### 2. Writes

| action | result |
|---|---|
| save (patch the draft's product) | draft reads the new product's draft; published row unchanged; status Modified |
| publish | published row takes the link and reads the product's published row; the products' published plan lists move |
| discard | the draft's link goes back to the published one |
| unpublish, publish again | published row goes from the product's published list and comes back (a new row, id 17: an ordinary insert, the generated column left alone) |
| duplicate | the copy keeps the link and joins the product's draft list |
| create translation filled from en | the French row keeps the link and reads the product's French draft |
| fill when the product has no version in that locale | **refused** ("The chosen product has no French (fr) version"): the copied link fails the target check. With the link cleared it works. Strapi drops such a relation instead; a product decision, not changed here |
| a document that isn't a product | refused ("The chosen entry isn't a product") |
| a script writing `is_list_row` | refused by Postgres ("can only be updated to DEFAULT"), not by Vantage: `calculated` keeps it out of forms and the API, but a script's patch still sends it |

Every copy goes through `fields(t)`, which never names `is_list_row`, so no copying code had to
change to leave the column out.

### 3. Scenario tests

The in-memory copies don't compute the column:

- Fixture rows must carry `is_list_row` by hand (each plan and product row, true/false matching
  `published_at`). Easy to get wrong, and nothing checks it.
- **Rows a step inserts have no value.** Duplicate, translate and a first publish insert plan
  rows; without help, `.ref("product")` on them fails ("parent row lacks the join column") and
  `where("is_list_row", true)` counts skip them. The fix is a `db:` callback on every such
  step, standing in for Postgres:

  ```yaml
  db: |
    db.ensures("plan", |row, id| {
      if row != () && row.is_list_row != (row.published_at == ()) { set("plan", id, #{ is_list_row: row.published_at == () }); }
    });
  ```

  It lasts one step, so it is repeated on each inserting step (3 of the 10 here), and on
  every table that gets the column. The report lists the values it wrote under `assumed`, so
  they are visible.
- Steps that only patch existing rows need nothing.

Verdict: workable but noisy: one more block per inserting step, and a test without it fails
in a confusing way rather than saying "this column is computed by the database".

### 4. What already used is_list_row

- All 297 scenarios green (the 288 earlier ones unchanged).
- A fresh database from `tests/schema.sql` + `tests/seed.sql` with this branch's image
  (`../experiments/stack.sh`, the CI stack job locally): admin probe passes, contract tests 90/90.
- Locally the contract tests read 81/90 after the trial's unpublish/publish cycle: Enterprise
  Shuttle's English published row became id 17, and Strapi's default order is by id. Data, not
  code; a reseed restores it.

### Insert through the relation (the known Vantage gap)

Not needed anywhere in plan -> product: linking is always a patch of the plan
(`product_document_id`), from the plan's form or from a product's list. The client offers no
`create()` on a collection reached through a relation (`product.plans.create` is not a
function), and the desktop's relation tabs are read-only.

## Fit with the app's design

- Good: one column whose truth Postgres owns; no hook, no CHECK, no drift; the relation YAML
  reads as the rule ("same document, locale and version"); every existing filter and the REST
  API unchanged; copying code untouched.
- Cost: scenario tests need the `db:` stand-in on inserting steps, and fixtures need the value.
- Limit for the next relations: a generated column can only read its own row. Link tables
  (`article_category`, `pricing_plan`, ...) have no `published_at` of their own, so their
  `is_list_row` (E4) can't be generated: it stays a stored stamp copied from the parent entry
  (as `locale` and `created_by_id` are). Types without draft & publish (category, FAQ, logo,
  blog_page, product_page) can't use `published_at IS NULL`: `content::normalise` sets their
  `published_at`. Their key is always true, a constant generated column (not tried here).

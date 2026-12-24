# 03 Relations: questions

The running LaunchPad Strapi was not opened for these rounds (the spec comes from Strapi's
source and the reference Postgres). Each question names the screen to open. Document ids are
from the seed: article "Case Study: …" `oqtq05m9iz4bryv5ryjf5wz2`, product "Mission Control
Plus" `gqw7wwpeuf4lisyaubf4dtxm`, category "content" `f0hsc82gdj5yax2ukpvx394s`, plan "Pro
Rocket" `ysf6c3nbf9n2ik07vr572kve`.

## Open

- Q1 (who may connect), re-asked 2026-12-22 on the new design:
  http://localhost:1337/admin/content-manager/collection-types/api::product.product/gqw7wwpeuf4lisyaubf4dtxm?plugins[i18n][locale]=en,
  field Plans; and the category "content", field Articles. In Strapi whoever may edit the entry
  on screen may add, remove and reorder its related entries from either side, even entries
  another author owns, and those aren't marked as changed. In ours a relation is part of the
  entry that **stores** it: a plan's product is the plan's, an article's categories are the
  article's, a block's plans are its page's. So you change a relation when you may edit that
  entry: an author adds categories to their own articles (any category), sets their own plans'
  product (any product), but can't add someone else's plan to their product, nor someone
  else's article to their category, nor reorder their product's plans when the plans are
  someone else's. Editors and super admins notice nothing (they edit all, in their languages).
  Keep ours (**recommended**: one rule, the same as every other change; a change shows as
  Modified and goes public on the entry it belongs to), or let the owner of either side change
  it (Strapi; needs an action that lifts the editorial rule for those writes, and a change of
  someone else's entry they won't see as theirs)?
- Q2 (when a product-side change goes public): same product screen, add a plan to the product
  or reorder its plans, then Publish the product. In Strapi publishing the **product** makes the
  published plans point at it in the new order. In ours the plan's product and its place in the
  list belong to the plan: they go public when the **plan** is published (the product's
  published Plans list changes then). Acceptable (**recommended**: each entry publishes its own
  fields; a plan that is already published reads the product's published version at once), or
  must publishing the product carry it (publishing would then also write the plans' published
  rows)?
- Q3 (relation-only changes): http://localhost:1337/admin/content-manager/collection-types/api::article.article/oqtq05m9iz4bryv5ryjf5wz2?plugins[i18n][locale]=en,
  remove a category and Save. Strapi then shows the article as Modified. Ours does the same
  (links are part of the entry's tree, which the status reads). Confirm (recommended).
- Q5 (create from the picker): same article, open the Categories combobox. Does LaunchPad's
  Strapi show "Create a relation" there? If so, now or later (postponed meanwhile)?
- Q6 (long lists): http://localhost:1337/admin/content-manager/collection-types/api::category.category/f0hsc82gdj5yax2ukpvx394s?plugins[i18n][locale]=en,
  field Articles. Strapi shows 5 and "Load More". We load the whole list and scroll after 5
  (recommended; LaunchPad's longest list is 10 logos in a brands block). OK?
- Q7 (picker search): search by every text field like the list's search (`search_text`,
  recommended now: the same box as the list view, and it finds an entry by its document id),
  or by the title only, as Strapi?

## Answered

From the user, 2026-12-22:
- Version key: **wait for computed keys**. The stored `is_list_row` column + CHECK is not wanted;
  03 stays paused until Vantage accepts an `expr:` column (or a literal) as a relation key
  (FEEDBACK.md "A relation can't use an `expr:` column…").
- Q1 link rights: whoever may edit the entry that holds the link — "should be able to edit one
  and read the other" (the picker offers only entries the person can read; the write is judged
  on the holding entry).
- Q2 when a link goes public: when the entry holding it (the plan) is published.

Coordinator, 2026-12-22: Q3 relation-only changes mark the entry Modified; Q5 "Create a
relation" postponed; Q6 the whole related list with scrolling, no "Load More"; Q7 the picker
searches every text field.

- Q4 (2026-12-16): a related entry opens in a **dialog** with its form, its own Save and "Open
  full page".

## Postponed

Nothing. Q5 was postponed until 2026-12-24, when the user asked for it: built
(relation-field.md, `RelationPicker`).

## Recorded without a question

- 2026-12-22: the version key is a stored `is_list_row` column with a CHECK, not a computed
  column: Vantage 1.21 joins only stored columns in dotted columns and roll-ups (verified,
  storage.md E1-E4). It can't drift: Postgres refuses a row where it disagrees with
  `published_at`.
- The seed's 8 cross-locale article links (French articles linked to English category rows,
  each also linked to the French version of the same category) are dropped: under document ids
  they would be duplicates. 16 French pricing-block links point at English plan rows in Strapi;
  stored by document they read the French plans. Tell the user when presenting the round.
- Vantage still has no literal on one side of a key (`is_list_row: { value: false }`); the
  published `category.articles` for chunk 10 is a `where` on the link table instead
  (populate.md). Worth adding to FEEDBACK.md's multi-key entry as the one remaining gap besides
  null-safe keys (not needed by 03 itself).

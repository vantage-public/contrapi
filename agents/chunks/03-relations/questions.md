# 03 Relations: questions

The running LaunchPad Strapi was not opened for this round (it may show the register screen;
the spec comes from Strapi's source and the reference Postgres). Each question names the screen
to open. Document ids are from the seed: article "Case Study: …" `oqtq05m9iz4bryv5ryjf5wz2`,
product "Mission Control Plus" `gqw7wwpeuf4lisyaubf4dtxm`, category "content"
`f0hsc82gdj5yax2ukpvx394s`, plan "Pro Rocket" `ysf6c3nbf9n2ik07vr572kve`.

## Open

- Q1 (who may connect): http://localhost:1337/admin/content-manager/collection-types/api::product.product/gqw7wwpeuf4lisyaubf4dtxm?plugins[i18n][locale]=en,
  field Plans. In Strapi, whoever may edit the product may add or remove any plan there, even a
  plan another author owns, and the plan isn't marked as changed. In ours a plan's product is a
  field of the plan, so an author may add or remove only their own plans from a product (they may
  still reorder the product's list if the product is theirs). For a link between an article and a
  category, the owner of either side may connect. Keep ours (recommended: you change only what you
  own), or allow the product's owner to take others' plans?
- Q2 (when a product-side change goes public, chunk 06): same screen, add a plan to the product,
  then Publish. In Strapi publishing the **product** makes the published plan point at it. In ours
  the plan's product is published when the **plan** is published. Acceptable (recommended: each
  entry publishes its own fields), or must publishing the product carry it?
- Q3 (relation-only changes, chunk 06): http://localhost:1337/admin/content-manager/collection-types/api::article.article/oqtq05m9iz4bryv5ryjf5wz2?plugins[i18n][locale]=en,
  remove a category and Save. Strapi then shows the article as Modified. We'd do the same
  (recommended). Confirm.
- Q4 (open a related entry): same article, click a category's name in Categories. Strapi opens a
  dialog with that entry's form (editable, its own Save, "Go to entry"). Keep the dialog
  (recommended), or open the related entry's page?
- Q5 (create from the picker): same article, open the Categories combobox. Does LaunchPad's
  Strapi (5.58) show "Create a relation" there? If so, do you want it now, or later?
- Q6 (long lists): http://localhost:1337/admin/content-manager/collection-types/api::category.category/f0hsc82gdj5yax2ukpvx394s?plugins[i18n][locale]=en,
  field Articles. Strapi shows 5 and "Load More". We'd load the whole list and scroll after 5
  (recommended; LaunchPad's longest list is 6). OK?
- Q7 (picker search): search by the title only, as Strapi (recommended), or by every text field
  like the list's search?

## Answered

(none yet)

## Postponed

(none)

## Recorded without a question

- The seed's 8 cross-locale links (French articles linked to English categories, each also
  linked to the French version of the same category) are dropped: under document ids they would
  be duplicates. Tell the user when presenting the round.

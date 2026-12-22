# 03 Relations: features

Re-specced 2026-12-22 on Vantage 1.21 multi-key relations (unpaused). The 2026-12-16 folded-key
design is gone. Scenarios are parked in `scenarios/` until the build moves them to `tests/`.

| feature | frontend | backend | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| Version key: stored `is_list_row` on the 12 content tables, held by a CHECK (an `expr:` key fails in 1.21, verified) | | `content::normalise` | `is_list_row` + CHECK | specced | relations.yaml#two-sided | storage.md |
| Relation storage: document-id targets, multi-key relations (document, locale, `is_list_row`), link components (`article_category`), `product_document_id` on plan and category | | document-service `transform/relations`, `utils/dp.ts`, `utils/i18n.ts` | `*_lnk` tables | specced | relations.yaml#two-sided | storage.md |
| To-one field with picker and search (plan.product, category.product) | `Relations.tsx` `RelationsInput` | `relations.ts:findAvailable` | `plans_product_lnk`, `categories_product_lnk` | specced | relations.yaml#plan-product | relation-field.md |
| To-many field with picker and search (article.categories, category.articles, product.plans, product.categories) | `RelationsInput`, `RelationsList` | `findAvailable`, `findExisting` | `articles_categories_lnk` | specced | relations.yaml#article-categories, #category-articles | relation-field.md |
| Connect and disconnect, staged until Save (links are rows of the form's `ComponentDraft`) | `useHandleDisconnect`, form `connect`/`disconnect` | document update | link rows | specced | relations.yaml#article-categories | relation-field.md |
| Drag (and keyboard) to reorder to-many lists, both sides ordered (04's `useReorder`) | `RelationsList` drag and drop | `*_ord` positions | `category_ord`, `article_ord`, `plan_ord` | specced | relations.yaml#article-categories, #category-articles, #product-plans | relation-field.md; Q6 |
| Draft / Published / Modified badge on each related entry | `DocumentStatus` in `ListItem` | `relations.ts:addStatusToRelations` | other-status row | specced | | relation-field.md |
| Open a related entry in a dialog with its form, "Open full page" (Q4 answered: dialog) | `RelationModal.tsx` | | | specced | | relation-field.md |
| Refuse a target of the wrong type, without a version in the entry's locale, or twice | | `validateLocale`, target uid | | specced | relations.yaml#connect-*, #plan-product-*, #component-link-* | storage.md |
| Who may connect: whoever may edit the entry that stores the link (editorial rule on the link's stamps) | | permission checker on the source | | specced | relations.yaml#author-links, #plan-product-others-plan, #reorder-author-product-owner | storage.md; Q1 |
| Two-sided relations read the same rows (product↔plan, product↔category, article↔category) | | `bidirectional-relations.ts` | | specced | relations.yaml#two-sided | consistency.md |
| Relation columns in lists: Product name, "3 articles" / "3 categories" with a popover | ListView `RelationMultiple` | | | specced | | relation-field.md |
| Relations from components and blocks: navbar/footer logo (to-one), social media card and brands logos, FAQ block faqs, pricing plans, related articles, related products, testimonials (7 link components) | component editors | | `components_*_lnk` | specced | relations.yaml#component-links | component-relations.md |
| Publish carries relations (links copied with the tree; published row keeps its id) | `DocumentActions` | `draft-and-publish.ts` | | specced | relations.yaml#publish-carries-relations, #component-links | consistency.md; Q2 |
| Warning before publishing an entry related to unpublished entries (`count_draft_relations`) | `PublishAction` dialog | `countDraftRelations` | | specced | relations.yaml#count-draft-relations | consistency.md |
| Modified on relation-only changes (links in `entry_tree_row`) | | | | specced | relations.yaml#modified-by-relations (live) | consistency.md; Q3 |
| Discard and unpublish carry relations | | | | specced | relations.yaml#discard-restores-relations, #unpublish-removes-published-links | consistency.md |
| Delete cleans relations on both sides, the published sources too | | FK cascade | | specced | relations.yaml#delete-cleans-relations | consistency.md |
| Duplicate copies relations, except a product's plans and categories; a category's articles too | | `clone.ts`, `clone-relations.ts` | | specced | relations.yaml#clone-relations | consistency.md |
| Translations: fill in maps links to the same documents in the new locale, missing ones dropped and counted; new translations start empty | | `internationalization.ts` | | specced | relations.yaml#translate-maps-relations | consistency.md |
| History versions hold links; restore skips and counts missing targets | History page | `history` plugin | | specced | relations.yaml#restore-relations (write on 13's fixtures) | consistency.md |
| Releases: no relation-dependency order needed | | `publish-order.ts` | | specced | | consistency.md |
| Desktop: relation tabs, `article_category` admin page (no dropdown on multi-key to-one columns) | | | | specced | | storage.md |
| Seed import of relations (36 article links, 16 plans, 12 categories, 247 component links, 8 logos) | | | `*_lnk` | specced | | storage.md#seed, component-relations.md#seed |
| Strapi `populate` shape for relations (input to chunk 10) | | `populate` | | specced (for 10) | | populate.md |
| Create a related entry from the picker ("Create a relation") | `RelationModal` create | | | postponed | | Q5 |

# 03 Relations: features

| feature | frontend | backend | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| Relation storage: document-id targets, one-column keys (`entry_key`, `draft_key`, `*_key`), `article_category`, `product_document_id` on plan and category | | document-service `transform/relations`, `utils/dp.ts`, `utils/i18n.ts` | `*_lnk` tables | specced | relations.yaml#two-sided | storage.md |
| To-one field with picker and search (plan.product, category.product) | `Relations.tsx` `RelationsInput` | `relations.ts:findAvailable` | `plans_product_lnk`, `categories_product_lnk` | specced | relations.yaml#plan-product | relation-field.md |
| To-many field with picker and search (article.categories, category.articles, product.plans, product.categories) | `RelationsInput`, `RelationsList` | `findAvailable`, `findExisting` | `articles_categories_lnk` | specced | relations.yaml#article-categories | relation-field.md |
| Connect and disconnect, staged until Save, under the unsaved-changes guard | `useHandleDisconnect`, form `connect`/`disconnect` | document update | link rows | specced | relations.yaml#article-categories, #category-articles | relation-field.md |
| Drag (and keyboard) to reorder to-many lists, both sides ordered | `RelationsList` drag and drop | `*_ord` positions | `category_ord`, `article_ord`, `plan_ord` | specced | relations.yaml#article-categories, #product-plans | relation-field.md; Q6 |
| Draft / Published / Modified badge on each related entry | `DocumentStatus` in `ListItem` | `relations.ts:addStatusToRelations` | other-status row | specced | | relation-field.md |
| Open a related entry (dialog with its form, "Go to entry") | `RelationModal.tsx` | | | specced | | relation-field.md; Q4 |
| Refuse a target of the wrong type, or without a version in the entry's locale | | `validateLocale`, target uid | | specced | relations.yaml#connect-not-a-category, #connect-no-locale-version, #plan-product-not-a-product | storage.md |
| Who may connect: owner of either side of a link; plan/category rows by their owner; list order by the list's owner | | permission checker on the source | | specced | relations.yaml#author-links, #plan-product-others-plan, #product-plans | storage.md; Q1 |
| Two-sided relations stay consistent (product↔plan, product↔category, article↔category) | | `bidirectional-relations.ts` | | specced | relations.yaml#two-sided | consistency.md |
| Relation columns in lists: Product name, "3 articles" / "3 categories" with a popover | ListView `RelationMultiple` | | | specced | | relation-field.md |
| Delete cleans relations on both sides | | FK cascade | | specced | relations.yaml#delete-cleans-relations | consistency.md |
| Duplicate copies relations, except a product's plans and categories | | `clone.ts`, `clone-relations.ts` | | specced | relations.yaml#clone-relations | consistency.md |
| Desktop: relation tabs, to-one dropdown (`product_document`), `article_category` admin page | | | | specced | | storage.md |
| Seed import of relations (36 links, 16 plans, 12 categories) | | | `*_lnk` | specced | | storage.md#seed |
| Create a related entry from the picker ("Create a relation") | `RelationModal` create | | | postponed | | Q5 |
| Publishing carries relations; warning about draft relations; Modified on relation-only changes | `DocumentActions` | `draft-and-publish.ts`, `bidirectional-relations.ts` | | not yet (chunk 06) | relations.yaml#publish-carries-relations (skip) | consistency.md; Q2, Q3 |
| Relations per locale on a new translation, fill from another locale | | `internationalization.ts` | | not yet (chunk 07) | | consistency.md |
| Relations from components (9 fields, to logo, faq, plan, article, product, testimonial) | | | `components_*_lnk` | not yet (chunk 04) | | storage.md, consistency.md |

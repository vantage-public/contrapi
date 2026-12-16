# 06 Draft & publish: features

Draft & publish is on for article, global, page, plan, product, redirection, testimonial; off for
blog_page, category, faq, logo, product_page (no publish UI there). Two rows per document and
locale: the draft (`published_at` NULL) and the published row. Specced 2026-12-16 from the
Strapi 5.66 source and the reference Postgres (the reference admin shows the register screen;
screens to confirm in Q6). Built 2026-12-16 (screenshots in `shots/`, git-ignored).

Notes: `notes/publish.md` (the action, how it passes the published-row rule, roles, required
fields), `notes/status.md` (the tree rule, live), `notes/unpublish-discard.md`, `notes/bulk.md`,
`notes/web.md`. Scenarios: `tests/scenarios/draft-publish.yaml` (+ 04's two publish scenarios,
05's `publish-carries-zone`).

| feature | frontend | backend | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| Publish one entry in one locale: the draft and its component/block trees copied over the published row, which keeps its id | EditView Publish | `collection-types.ts:publish`, `repository.ts:publish` | published row updated in place; its trees replaced | built | draft-publish#publish, #whole-tree; components#publish-carries-components; dynamic-zones#publish-carries-zone | publish.md |
| Republish after edits updates the same published row | Publish | same | same row id | built | draft-publish#publish (step 4) | publish.md |
| Publishing passes the "published version can't be edited" rule; no client can (the `publishing` flag, set and cleared inside the action) | | hooks | `publishing` on 7 tables | built | draft-publish#client-cannot-open-published | publish.md, Q4 |
| The desktop admin is never restricted (break-glass): past the published-row lock, the flag rule, owner and role checks; data-integrity rules still hold | desktop row actions Publish / Unpublish / Discard changes on the 7 D&P pages | `lib/content.rhai` `is_desktop` | `admin_session.desktop`, session field `desktop` | built | edit-entries#hook-guards, components#nested-under-published-row, dynamic-zones#published-zone, draft-publish#desktop-publishes | Q4 (answered) |
| Required fields and min length enforced only on publish; slug unique among published rows | field errors | `entity-validator` | partial unique index `<type>_slug_published` | built | draft-publish#required-on-publish, #published-slug-taken; components#publish-requires-component-fields | publish.md |
| Authors can't publish or unpublish (Strapi's default Author role); editors and super admins can | Publish disabled for authors ("Only editors can publish"), ⋯ Unpublish disabled, no bulk buttons | `role.ts` Author minus `explorer.publish` | | built | draft-publish#author-may-not-publish, #author-may-not-unpublish | publish.md |
| Unpublish (Keep draft / Replace draft) | ⋯ Unpublish, dialog when Modified | `unpublish`, `discardDraft` | published row and its trees deleted | built | draft-publish#unpublish, #unpublish-replace-draft | unpublish-discard.md |
| Unpublish a single type (editors, with the confirm) | ⋯ Unpublish on Global | | | built | (as unpublish) | Q7 |
| Discard changes: the draft restored from the published version, same draft id | ⋯ Discard changes | `discardDraft` | draft patched, trees replaced | built | draft-publish#discard, #author-discards-own | unpublish-discard.md |
| Save without publishing | Save | `repository.update` | draft only | built (02) | edit-entries#save-draft | 02 save-and-create.md |
| Status Draft / Published / Modified over the entry and its trees (04 Q3), list and edit view | badge, Status column, menu dots | `document-metadata.ts:getStatus` | `entry_type`/`entry_id` on tree rows, `entry_tree_row` view | built | (read; checked live) | status.md, Q2 |
| Live status updates (other people's edits and publishes) | list, edit view, menu dots | (ours) | `postgres: listen` | built | (checked in the browser) | status.md |
| Bulk publish with the validation table | list selection bar, "Publish entries" modal | `PublishAction.tsx`, `bulkPublish` | | built | draft-publish#bulk | bulk.md, Q1 |
| Bulk unpublish | list selection bar | `bulkUnpublish` | | built | draft-publish#bulk | bulk.md |
| Draft / Published tabs (published version read-only) | EditView tabs | | | built | | web.md |
| ⌘/Ctrl+Shift+Enter publishes (ours, accepted extra; Strapi has it too) | `useEditShortcuts` | | | built | | web.md |
| Published by `<name>` in the Information box (ours) | Information | | published row `updated_by_id` (`published_by_name`) | built | draft-publish#publish | publish.md, Q5 |
| No publish UI on the five types without draft & publish | | | | built | draft-publish#publish-without-draft-and-publish | web.md |
| Warning when publishing an entry whose relations are drafts | Publish confirm | `countDraftRelations` | | postponed | | waits for 03 (paused); web.md "Relations" |
| Publish/unpublish/discard carry relations (link rows) | | `*-relations.ts` sync | link tables | postponed | 03's relations.yaml (skipped) | waits for 03; publish.md, 03 consistency.md |
| First-published date | Information | `first-published-at.ts` | (no column in LaunchPad) | postponed | | Q3 |

# 02 Edit view: features

Studied 2026-12-16 from the code (`refs/strapi` 5.66) and the reference database (Postgres,
`launchpad-postgres-1`). The reference admin showed "register admin" (database reset, no admin
user), so no screen was used; the screens to confirm are in `questions.md`.

Specs: `notes/edit-form.md` (the screen, inputs, header, information, single types, delete),
`notes/save-and-create.md` (draft rows, status, document ids, stamps, the actions and hooks),
`notes/validation.md` (field rules), `notes/uid-slug.md`, `notes/blocks-editor.md`,
`notes/duplicate.md`, `notes/keyboard-and-live.md` (ours: shortcuts, next/previous, live
banner; plus the unsaved-change guard). Scenario: `tests/scenarios/edit-entries.yaml`.

Built 2026-12-16 (implementer): hooks on the 12 content tables with the rules in
`lib/content.rhai`; actions `create_entry`, `clone_entry`, `generate_uid`, `check_uid`,
`describe_fields`; `api/admin.yaml` entities allow `update` of their `writable:` fields only;
web `EditView` / `CreateView` (`web/admin/src/pages/EditView.tsx`, components in
`src/components/edit/`), `/gallery`; desktop row actions Duplicate and Regenerate slug. Ours
beyond the spec: authors may save only their own entries (hook, `may_change`, scenario
`author-edits-*`); "Created/Updated by" names come from `table/admin_name.yaml` (FEEDBACK.md).
Shots in `shots/`. Not yet compared with Strapi's screens (Q1 open).

| feature | frontend | backend | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| Edit form layout per type (rows, widths, labels, hints) | EditView `FormLayout` | `strapi_core_store_settings` `layouts.edit` | | built | | edit-form.md |
| String and text inputs (one line / multi-line) | `InputRenderer` | | | built | | edit-form.md |
| Integer input | `InputRenderer` | | | built | | edit-form.md; `plan.price`, `product.price` |
| Boolean input (toggle, default false) | `InputRenderer` | | | built | | edit-form.md; `plan.featured`, `product.featured` |
| Enumeration and JSON inputs | `InputRenderer` | | | built | | edit-form.md; only inside components (`shared.button.variant`, `shared.seo.structuredData` …): built here as inputs in the gallery, wired in chunk 04 |
| UID slug: generate from target, Regenerate, availability check | `FormInputs/UID.tsx` | `services/uid.ts` | | built | edit-entries#uid | uid-slug.md |
| Blocks rich-text editor (`article.content`) | `FormInputs/BlocksInput` | `entity-validator/blocks-validator.ts` | `articles.content` JSON text | built | | blocks-editor.md; image blocks read-only until 08 |
| Field rules: required, max length, min, UID format, unique slug | form + `entity-validator` | `validators.ts` | | built | edit-entries#hook-guards, #create-draft | validation.md |
| Create an entry (collection type), new document id, draft row | Header "Create an entry", Save | `collection-types.ts:create`, `repository.create` | one draft row | built | edit-entries#create-draft | save-and-create.md |
| Create a single type in the current locale | single type view, Save | `single-types.ts:createOrUpdate` | one row, document id shared across locales | built | edit-entries#single-type | save-and-create.md |
| Save: changed fields of the draft row only (`$flash()`); status becomes Modified | Save, "Saved document" | `repository.update` | draft row; published row untouched | built | edit-entries#save-draft | save-and-create.md |
| Save on a type without draft & publish (one row, `published_at` moves) | Save | `draft-and-publish.ts:statusToData` | the only row | built | edit-entries#save-logo | save-and-create.md |
| Created/updated/published by and when, document id: always visible in the right column | Header ⋯ menu `Information` | `setCreatorFields` | `created_by_id`, `updated_by_id` | built | edit-entries#create-draft | edit-form.md, save-and-create.md; Q6 |
| Delete from the edit view (this locale / all locales) | Header ⋯ | `collection-types.ts:delete` | | built | delete-entries (01) | edit-form.md; reuses `delete_entries` |
| Duplicate (clone) from the list and the edit view: one click, new draft with a free slug | list ⋯ Duplicate, `/create/clone/:id` | `collection-types.ts:clone/autoClone` | new document, draft row | built | edit-entries#duplicate | duplicate.md; Q5 |
| Row actions Edit and Open in new tab (from 01) | list ⋯ | | | built | | edit-form.md |
| Unsaved-change guard | `Blocker` | | | built | | keyboard-and-live.md |
| Relations, media, components, dynamic zones shown as placeholders | | | | built | | edit-form.md; chunks 03, 08, 04, 05 |
| Keyboard: ⌘S/⌘↵ save, publish (06), ⌘⌥↓/↑ and J/K next/previous, "‹ 3 of 11 ›" (ours, partly Strapi) | `keyboardShortcuts.ts` | | | built | | keyboard-and-live.md; Q4 decided |
| Live banner when someone else changed the open entry, clashing fields marked (ours) | | | | built | | keyboard-and-live.md; Q3 |
| Two editors: only changed fields saved; different fields both survive, same field later wins (ours) | | client draft `$flash()` | draft row | built | edit-entries#save-stale-copy | save-and-create.md; Q3 |
| Published row never edited directly (only publish, 06) | | | published row | built | edit-entries#hook-guards | save-and-create.md |
| Slug follows the title on a new entry (ours) | | | | built | | uid-slug.md; Q2 |

# Duplicate (clone)

## What the user sees

- List row ⋯ → **Duplicate**.
  - Types with no UID field and no "stealing" relation: the copy is made at once and its edit
    view opens (`…/:type/<new documentId>`), toast "Cloned document".
    In LaunchPad: category, faq, logo, plan, redirection, testimonial.
  - Types with a UID or a two-sided one-to-one / one-to-many relation: article (`slug`), page
    (`slug`), product (`slug`; also `plans` and `categories`, one-to-many). A dialog **"Duplicate"**: "This entry can't be duplicated directly. A new entry will be
    created with the same content, but you'll have to change the following fields to save it."
    with the field list (`slug` — "Identical values in a unique field are not allowed"), Cancel /
    **Create**. Create opens `…/:type/create/clone/<sourceId>`: the form filled with the source's
    values, status badge Draft, Save enabled at once; the slug shows Unavailable.
  - Save on the clone form creates the copy and goes to its edit view.
- The copy is made **in the current locale only**, as a draft (D&P types), with a new document
  id. Its other locales are not copied.

## What the original's code does

- `collection-types.ts:autoClone`: `getProhibitedCloningFields` (`controllers/utils/clone.ts`):
  any `uid` or `unique` field, and two-sided `oneToOne`/`oneToMany` relations (the copy would
  steal the related entries); non-empty → 400 with `prohibitedFields`.
- `collection-types.ts:clone`: finds the source's **draft** in the request locale, sanitises the
  body (the form's values override), `setCreatorFields` (created and updated by the user),
  `documentManager.clone(documentId, { ...body, locale })`.
- `document-service/repository.ts:clone`: reads the source rows of that locale with
  `publishedAt: { $null: hasDraftAndPublish }` (D&P: the draft row; otherwise the only row),
  drops `id`, `createdAt`, `updatedAt`, merges the body, a new `createDocumentId()`, creates with
  `status: 'draft'` (D&P → draft row; non-D&P → published row), then copies components and
  relations (chunks 03-05).

## Anti-patterns

- **A dialog, then a form, for one task** ("can't be duplicated directly" → Create → a form
  whose slug says Unavailable). → One click (Q5, answered): Duplicate makes the new draft at
  once, with a free slug (`orbit-1`), and opens its edit view. Same for every type.

## What Vantage already does

- Hooks give the copy its document id, stamps and field checks.
- The desktop binder has no Duplicate of its own; a desktop row action calls `clone_entry`.

## Our design

- Action `clone_entry { type, document_id, locale, values? }`: source = the draft row (D&P) or
  the only row of `document_id` in `locale` (non-localized: locale ignored); none →
  `fail("The entry to duplicate no longer exists")`. New row = the source's editable fields
  (`content::fields`), then `values` on top (optional overrides; keys outside the fields →
  `fail("Unknown field ...")`), each UID field not given in `values` replaced by the first free
  value after the source's (`orbit` → `orbit-1`, the `generate_uid` rule), a new `document_id`
  (hook), the same locale, `published_at` NULL on D&P types, `now()` otherwise (hook).
  A slug given in `values` that is taken is refused by the hook
  (`Slug "launch" is already used by another article in English`). Returns
  `{ document_id, id, renamed }` where `renamed` maps each changed UID field to its new value
  (`{ slug: "orbit-1" }`, empty when none). Relations, components and blocks rows are copied by
  the chunks that add them (03, 04, 05) inside this action, which then becomes `atomic: true`.
- Web: `RowMenu` Duplicate and the edit view header ⋯ Duplicate call `clone_entry` (no
  `values`) and navigate to `/content-manager/collection-types/:type/<new documentId>?locale=…`
  with a toast "Duplicated" and, when `renamed` has a slug, a notice under the slug field "Slug
  changed from orbit to orbit-1". No clone route, no dialog. Duplicating from an edit view with
  unsaved changes asks the unsaved-change question first.
- Desktop: a row action **Duplicate** on each content type's binder (inline body calling
  `actions.clone_entry(#{ type: "<type>", document_id: row.document_id, locale: row.locale })`).

## How it is checked

`tests/scenarios/edit-entries.yaml#duplicate`: a new document id, one draft row in the locale
only, the source's values with the slug renamed (`launch` → `launch-1`), source untouched;
what-ifs: a slug override that is taken (refused), source with a published row (only the draft
is copied), a logo (non-D&P: the copy's row is published), a missing source.

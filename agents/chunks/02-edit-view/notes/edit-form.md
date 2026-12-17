# The edit view: layout, inputs, header, information, single types, delete

Strapi's screen was not opened (register screen, Q1); this is from the code and the stored
layouts. Window 1050 px wide as in 01.

## What the user sees

URL `/admin/content-manager/collection-types/api::article.article/<documentId>?plugins[i18n][locale]=en`
(create: `…/create`, clone: `…/create/clone/<sourceId>`; single types
`/single-types/api::global.global?…`).

Header (`EditView/components/Header.tsx`):
- **← Back** (to the list, keeping its query), the **title** = the main field's value
  ("Untitled" when empty; "Create an entry" when creating), the **status badge** under it
  (Draft / Published / Modified; D&P types only).
- Right: the **locale** select (i18n, chunk 07: here it only switches between existing
  locales), and **⋯ More actions**: plugin actions (Edit the model, Configure the view: not
  ours, YAML), **Delete entry (all locales)** / i18n's **Delete locale**, **Copy document ID**
  (collection types), and an **Information** block at the bottom of the menu:
  - Published: `<relative time> by <author>` (when a published row exists),
  - Updated: `<relative time> by <author>` (the draft row),
  - Created: `<relative time> by <author>`,
  - Document ID (collection types).
  "by …" is left out when the row has no user (every seed row).
- D&P types: **Draft | Published** tabs above the form (chunk 06; the Published tab is
  read-only).

Body: a white card with the fields in a 12-column grid, then a right column with the **Entry**
panel: **Publish** (primary), **Save** (secondary, disabled until something changes), ⋯ with
Unpublish / Discard changes (06). Non-D&P types show only **Save**.

Field layout per type (`strapi_core_store_settings` `layouts.edit`, sizes of 12):

| type | rows |
|---|---|
| article | title 6, slug 6 · description 6, categories 6 · content 12 · image 6 · dynamic_zone 12 · seo 12 |
| blog_page | heading 6, sub_heading 6 · dynamic_zone 12 · seo 12 |
| category | name 6, product 6 · articles 6 |
| faq | question 6, answer 6 |
| global | navbar 12 · footer 12 · seo 12 · admin_title 6, add_to_cart 6 · your_cart 6, buy_now 6 |
| logo | image 6, company 6 |
| page | slug 6 · dynamic_zone 12 · seo 12 |
| plan | name 6, price 4 · perks 12 · product 6, sub_text 6 · featured 4 · CTA 12 · additional_perks 12 |
| product_page | heading 6, sub_heading 6 · dynamic_zone 12 · featured_heading 6, featured_sub_heading 6 · popular_heading 6, popular_sub_heading 6 · seo 12 |
| product | name 6, slug 6, description 6, price 4 · perks 12 · plans 6, featured 4 · images 6, categories 6 · dynamic_zone 12 |
| redirection | source 6, destination 6 |
| testimonial | text 6 · user 12 |

Labels: the field name unless relabelled ("Sub text", "Admin Title", "Add to cart", "Your cart",
"Sub Heading", "Featured Heading" …); one hint: article `description` "Appears on the /blog
page". `createdAt/updatedAt/createdBy/updatedBy` are hidden in the form.

Inputs (`InputRenderer.tsx`):
- `string` → one-line text; `text` → multi-line textarea; `uid` → `notes/uid-slug.md`;
- `integer` → number input, whole numbers, empty allowed;
- `boolean` → a two-state toggle **False | True** (with "Clear" when not required; default false
  for `featured`);
- `enumeration` → select with "Choose here" placeholder and the values (components, chunk 04);
- `json` → a code editor with JSON syntax check (`shared.seo.structuredData`, chunk 04);
- `blocks` → `notes/blocks-editor.md`;
- required → `*` after the label; errors in red under the input; hints in grey under it.

## What the original's code does

- `EditViewPage.tsx`: loads the draft row of the document in the locale (or the published row on
  the Published tab), builds the form from the edit layout, `Blocker` for unsaved changes.
- `FormLayout.tsx` / `InputRenderer.tsx`: the grid and the input per type; relations, media,
  components and dynamic zones render their own inputs.
- `Header.tsx:Information` (above): created/updated from the draft row, published from the
  published row.
- Delete from the header: `useDocumentActions().delete` → `DELETE …/:id?locale=` (all locales
  for "Delete entry (all locales)"; i18n's "Delete locale" only this locale). Toast "Deleted
  document", back to the list.

## Anti-patterns

- **Who changed it and when is hidden in a ⋯ menu.** → Shown in the right column, under the
  Entry panel, always visible (Q6, answered).
- **"Edit the model" / "Configure the view" in an editor's menu.** Those are desktop admin
  (YAML) in ours → left out of the web menu.
- **Relabelled-or-raw labels** ("Sub Heading" next to "sub_text") → human labels everywhere,
  as decided in 01 Q1.

## What Vantage already does

- Desktop: each binder's Details tab is the edit form for any row (string, int, bool inputs,
  Save, Revert, Delete with confirmation); the hooks give it the same rules. Nothing to build.
  The desktop isn't the editors' screen and keeps no layout rows.
- Web reads: `db.<entity>.where({ document_id, locale, is_list_row: true })` gives the draft
  row (D&P) or the only row; live, so it follows other people's saves.

## Our design (web, `web/admin`)

Routes (Strapi's shape without `api::`):
- `/content-manager/collection-types/:type/create?locale=`
- `/content-manager/collection-types/:type/:documentId?locale=` (+ the list's query kept in
  `list=` so Back, next and previous return to the same page; `keyboard-and-live.md`)
- `/content-manager/single-types/:type?locale=` (replaces 01's read-only `SingleTypeView`)

(No clone route: Duplicate creates the copy and opens it, Q5.)

Screen `EditView` (one component for create, edit and single types). Editing an existing row:
the form edits the client draft of the live record from `useServo(model)`; Save is
`$flash()` (only the dirty fields). Creating: the form holds plain local values and Save calls
`create_entry`, then navigates to the new document (save-and-create.md).
- `EditHeader`: Back, title, `StatusBadge` (01's), `LocalePicker` (switch to an existing locale;
  creating a translation is chunk 07), ⋯ menu: **Duplicate** (collection types), **Copy
  document ID**, **Delete entry (English (en))** and **Delete entry (all locales)** (localized)
  or **Delete entry** (others) through 01's `DeleteDialog` and `delete_entries`, then back to
  the list.
- `EditForm`: the layout table above from `contentTypes.ts` (`edit: [[{ name, size }]]` per
  type, labels and hints); inputs `TextField`, `TextAreaField`, `NumberField`, `BooleanToggle`,
  `UidInput`, `BlocksEditor`; for 04 already in the gallery: `EnumSelect`, `JsonEditor`.
  Rules come from the server: a hook's refusal goes under its field (`$errors`, or the field
  whose label the message starts with); the `*` and the
  max-length counter come from `content::fields` through the action `describe_fields`
  (save-and-create.md), never hard-coded in the web app; `contentTypes.ts` keeps only the
  layout and labels.
- `FieldPlaceholder` for fields of later chunks, in their place and width, greyed:
  "Relations arrive with chunk 03" (article.categories, category.product, category.articles,
  plan.product, product.plans, product.categories), "Media … chunk 08" (article.image,
  logo.image, product.images), "Components … chunk 04" (seo, navbar, footer, perks,
  additional_perks, CTA, user), "Dynamic zone … chunk 05" (dynamic_zone). Read-only, no value.
- `EntryPanel` (right column): **Save** (disabled until changed or while saving; ⌘S / ⌘↵),
  **Publish** on D&P types disabled with "Publishing arrives with chunk 06"; then
  `InformationPanel` (Q6, answered: always visible here, not in the ⋯ menu, which keeps only
  actions): Created `<relative>` by `<name>`, Updated `<relative>` by `<name>`, Published
  `<relative>` (when a published row exists; "by" arrives with 06), Document ID with a copy
  button. Relative time with the exact date on hover, as in 01; live.
- Toasts: "Saved document", "Created document", "Duplicated", "Deleted document".
- 01's `RowMenu`: **Edit** (opens the edit view), **Open in new tab** (same URL, new tab),
  **Duplicate** (`notes/duplicate.md`) become active; a row click opens the edit view instead of
  01's `EntryPreview` drawer, and **Create new entry** is enabled.

Desktop: unchanged binders; a **Duplicate** row action per content page (duplicate.md).

## How it is checked

Display: the browser on each type's edit view (article en draft "5 Reasons…", a Published one,
a Modified one after a save, category, logo, plan with price/featured, the three single types),
side by side with Strapi once Q1 is resolved. Writes: `tests/scenarios/edit-entries.yaml`.

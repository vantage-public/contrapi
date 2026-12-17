# Edit view: Publish, Unpublish, Discard, the Published tab, the shortcut

What the web's edit view does with 06's actions. The list's bulk buttons are `bulk.md`.

## What Vantage already does

- Actions as client methods: `db.run.publish_entries.start(args)` / `run.done`, the refusal's
  message whole (`fail()`), no retry on reconnect twice (run ids). Nothing to build.
- The open draft record and the list rows are live; after publish the badge and the
  Information box follow without a reload (`status.md`).
- Field refusals under the field: 02's rule (a message starting with a field label).

## What the user sees in Strapi

- Right column "Entry" panel: **Publish** (primary, full width), **Save** (secondary), ⋯ with
  **Unpublish** and **Discard changes**. Tooltips: "Ctrl / Cmd + Shift + Enter to publish",
  "Ctrl / Cmd + Enter to save".
- **Draft | Published** tabs above the form on D&P types; the Published tab shows the published
  version read-only (Publish, Save disabled there), and is disabled while the entry has never been
  published.
- Types without draft & publish (blog_page, category, faq, logo, product_page): no Publish, no
  tabs, no ⋯ publish entries, no status badge; Save writes the published row.
- After publishing: toast "Published document"; after unpublish "Unpublished document"; after
  discard "Changes discarded".

## Our design

- `EntryPanel` (exists, `components/edit/panels.tsx`): Publish enabled when the type has D&P, the
  role may publish (Super Admin, Editor; authors see it disabled with the tooltip "Only editors
  can publish"), the Draft tab is active, and the entry is Draft or Modified or the form is dirty.
  With a dirty form, Publish runs Save first (02's `$flash()` and component writes) and stops if
  Save was refused; then `publish_entries({ type, document_ids: [id], locale })`. A refusal goes
  under its field (02's rule) with Strapi's toast "There are validation errors in your
  document. Please fix them before saving."; a component field's message under that component
  field (04's web form).
- ⋯ menu: **Unpublish** (Published or Modified, may publish): Published → runs at once;
  Modified → the dialog with **Keep draft** / **Replace draft** (`replace_draft`). **Discard
  changes** (Modified only; authors on own entries): confirm "Are you sure?" →
  `discard_draft`. Both red (danger), as Strapi.
- **Draft | Published** tabs (`EditTabs`): the Published tab reads the published row
  (`where({ document_id, locale, is_list_row: false })`) and its component and block trees,
  read-only (the 04/05 form components in a read-only mode); disabled with "Not published yet"
  when there is none.
- Information box: Published `<relative>` by `<published row's updated_by.name>` (ours: the
  publisher; Strapi shows no name); Updated uses `content_updated_at` (`status.md`).
- No publish UI at all on the five types without D&P (`contentTypes.ts` `draftAndPublish`
  false): exists for the badge; Publish and the tabs follow the same flag.

### Shortcut

⌘/Ctrl+Shift+Enter publishes (already wired in `components/edit/hooks.ts` as `h.publish`, and
in the `?` sheet as "arrives with chunk 06": change the label to "Publish"). Not ⌘/Ctrl+Shift+P:
Firefox binds it to "New private window" (a page can't count on getting it first), other tools use it for
a command palette (we already have ⌘K), and Strapi's own users know ⌘⇧↵ from the original and
from our Save on ⌘↵. It does nothing when Publish is disabled, and inside a dialog. Unpublish and
discard get no shortcut (destructive, behind a dialog).

## Relations (03, paused): what Publish must later do

Strapi's confirm when the entry links to drafts: "This entry is related to N draft entries.
Those relations will not be included in the published version. After publishing the related
entries, republish this entry to include those relations." / "N linked entries are still in
draft. They will appear on the live site once those entries are published." / "Do you still want
to publish?" with **Publish** or **Publish without relations**
(`DocumentActions.tsx:PublishAction`, counts from `countDraftRelations`). In ours a link stores
the target's `document_id` and a read picks the same status (03 storage.md), so a link to a
never-published entry simply reads nothing on the published side and appears once the target is
published. 03 then adds: a `count_draft_relations(type, document_id, locale)` read action, the
dialog before `publish_entries`, the same line in Discard's confirm, and the link copies inside
`publish_entries` / `discard_draft` (`publish.md`, `unpublish-discard.md`). Nothing now.

## How it is checked

Browser (web dev container), as Ed (editor) and Ann (author): publish a Modified plan with a
dirty form (Save then Publish), a refusal under Description on an article, Unpublish both ways,
Discard, the Published tab, the shortcut, and the disabled Publish for Ann; a blog page shows
none of it.

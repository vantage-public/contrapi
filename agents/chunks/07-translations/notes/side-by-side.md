# Side-by-side translation (ours, accepted extra)

"The translator sees the source locale next to the target, field by field, with what changed in
the source since the last translation." Strapi has nothing like it (its translator switches the
locale picker back and forth); no Strapi screen to compare. Wireframe for approval:
`mockups/side-by-side.html` (filled, outdated, "No translation yet" and error states).

## What Vantage already does

- The target's editing: 02/04/05's form components on the target draft (fields, component and
  block trees, live record, field refusals under the field). The view reuses them.
- A read that needs `lib/` (tree walks, JSON) is a `kind: script` action with `returns:`; the
  web calls it with `db.run.<action>.start(...)`.
- Live: the source draft row and its tree tables already notify (06); the view re-runs the
  diff when the source row's `content_updated_at` changes.

## Our design

### Paths: one name per translatable value

`content::translation_values(h, t, row)` → a map path → value for the row's fields (all per
locale, Q1) and every component and block field of its trees:

- entry fields: `title`, `description`;
- a single component: `<place.field>.<column>`: `seo.meta_title`;
- a repeatable one: `<place.field>[<i>].<column>` with `i` the 0-based order by `position`
  among its siblings: `perks[2].text`;
- a zone: `dynamic_zone[<i>]:<component>.<column>`, nested below it the same way:
  `dynamic_zone[0]:hero_block.ctas[1].text`.

`copy_tree` keeps positions, so a translation created or filled from its source has the same
paths. Values as stored (strings, numbers, bools, blocks JSON text); enum and URL columns are
included (a translator may localise a link).

### `action/translation_diff.yaml` (new; `kind: script`, read only, label "Compare with the source")

- params `type`, `document_id`, `locale`, `from_locale` (optional, as `mark_translated`).
- returns:
  - `source_locale: string`, `state: string` (`translation_state`), `outdated: bool`,
    `marked: bool` (`translated_at` set), `translated_at`, `source_updated_at` (the stamp now);
  - `fields: array` of maps, in form order (entry fields, then trees in layout order):
    `path`, `label` ("SEO › Meta title", "Perks 3 › Text", "Dynamic zone 1 (Hero) › CTAs 2 ›
    Text"), `kind`, `source` (now), `source_then` (from the snapshot; `()` when there is no
    snapshot or the path is new), `changed` (bool: a snapshot exists and the value differs or
    the path is new in the source), `target`, `target_table`, `target_id`, `target_field` (where
    the web edits it; `()` when the target lacks the path), `only_in` (`"source"`,
    `"target"` or `()`);
  - `changed: array` of the changed paths; `removed: array` of paths in the snapshot that the
    source no longer has.
- Refusals as `mark_translated` (same messages). Any role that may read the entry.

### The screen (`/content-manager/collection-types/:type/:documentId/translate?locale=fr&from=en`)

- Opened from the worklist, from the edit view of a non-default locale (header button
  "Translate side by side", ours), and from the switcher's "Outdated" mark.
- Header: entry title, "English (en) → French (fr)" with a source picker (the document's other
  locales), state badge (Not translated / Outdated / Up to date), "Translated … by …".
- Body: one row per path: label; left, the source value read-only (blocks rendered read-only by
  02's editor); when `changed`, a "Changed" tag and the old value (`source_then`) struck through
  above the new one, words diffed; right, the target input (02/04/05 inputs bound to
  `target_table`/`target_id`/`target_field`, saved with 02's Save). Filter chips: All / Changed
  only / Empty in target. "Copy from source" per row (fills the input; ours, small).
  Rows `only_in: "source"` (a component the target lacks) show "Not in French (fr)"; the
  header's **Fill in from English (en)** (the form fill of `create-and-fill.md`: fields filled,
  trees as a pending copy, stored on Save by `save_filled_translation`) brings them over.
  Per-component copy is not offered.
- Footer: **Save** and **Mark as translated** (Q5, explicit; it saves first when the form is
  dirty, then runs `mark_translated`), and the usual Publish for D&P types (06). After marking,
  the Changed tags disappear (the snapshot is the source now).
- No target yet (opened from a Missing worklist row): "No translation yet" with **Create**
  (empty) and **Fill in from English (en)**; both lead to the create-locale form.
- Error: `translation_diff` refused or failed → the message in a banner with **Try again**; the
  target form still works.
- Without a snapshot (seeded translations, `not_translated`): no Changed tags, a note "No record
  of the source at the last translation; marking it now starts tracking changes".
- Live: the source's changes re-run `translation_diff` (debounced) and show "The English
  version changed while you were translating" with the new Changed tags.

### Desktop

`translation_diff` and `mark_translated` as toolbar entries on the content pages (forms with
type, document, locale); the diff shows as the action's result. No custom desktop view.

## How it is checked

- Scenario `outdated`: `translation_diff` returns `changed == ["title"]` and the old and new
  title after a source edit, `removed` after a component removal, nothing after marking.
- Browser: the mockup first; then a fr article with an edited en title and a removed en SEO
  field.

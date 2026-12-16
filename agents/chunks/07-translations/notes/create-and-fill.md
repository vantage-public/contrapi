# Create a translation, fill in from another locale, the locale switcher, delete one locale

Every LaunchPad field is per locale (Q1, answered: like Strapi). A new locale version copies
nothing by itself; "Fill in from another locale" fills the **form**, and nothing is stored until
Save (Q2, answered).

## What Vantage already does

- Several rows as one write: `atomic: true` script actions. 04's `copy_tree` copies a whole
  component and block tree (positions kept); 06's `delete_tree` removes one. The fill-save
  combines them; nothing new in the pattern.
- Every row an action writes runs the content and component hooks (field rules, slug unique per
  locale among drafts, the locale check of `locales.md`), so the action restates no rule.
- Ordinary saves stay record writes: 02's `$flash()` on the draft record and 04/05's component
  record writes. Only a save that carries a fill goes through an action.
- Live: the edit view's record, the list rows and the switcher follow the new rows (01/06).
- 02's `check_uid` shows a taken slug under the field before Save.

## What the user sees in Strapi

- **Locale switcher** (edit view header, `CMHeaderActions.tsx:LocalePickerAction`): "Locales",
  every locale the user may read, default first; an existing one shows its name and a status
  pill (Draft / Published / Modified, D&P types only); a missing one a ➕ icon and "Create
  **French (fr)** locale". Picking a missing one opens an empty create form for the same
  document.
- **Fill in from another locale** (globe icon in the header, `FillFromAnotherLocaleAction`):
  dialog "Confirmation", "Your current content will be erased and filled by the content of the
  selected locale:", select "Locale" ("Select one locale..."), **No, cancel** / **Yes, fill
  in**. Disabled when the document has no other locale. It fills the form; Save stores it.
- **Delete entry (French (fr))** in the ⋯ menu and the list row menu: "Are you sure?"; deletes
  that locale's draft and published rows; back to the list.

## What the original's code does

- Create a locale: `POST …/:model?locale=fr` with the form and the same `documentId`
  (`copyNonLocalizedFields` copies nothing in LaunchPad: no shared fields).
- `services/fill-from-locale.ts`: the source locale's **draft**, deep-populated; strips `id`,
  `documentId`, `locale`, timestamps, `publishedAt`, `localizations`, passwords; components and
  zone entries get new temp keys (they become new rows when the form is saved); relations are
  re-pointed to the same documents in the target locale, dropped when missing there
  (`resolveRelationsForLocaleBatch`). The browser holds the whole copied tree until Save.
- A copied uid taken in the target locale fails the Save with a field error.

## What the database shows (reference Postgres, read-only)

`articles` `oqtq05m9iz4bryv5ryjf5wz2`: en draft 2 / published 11; fr draft 5 / published 10,
created a month after en with its own title and slug. Each locale's rows have their own component
rows (`articles_cmps`: entity 2 → cmp 2, entity 5 → cmp 5). `products`: fr rows created
2026-02-19 with the en names and slugs (filled in, never translated). `testimonials`: en only.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| The browser copies the whole component/zone tree into the form and sends it back as new rows: a second copy of the tree logic, on the client | The form holds only the entry's own fields; Save sends "filled from fr at 10:02" and the server copies the trees with `copy_tree`, the function publish, discard and duplicate use |
| A fill on an existing translation followed by a failed save leaves half the form changed, half not | The fill-save is one atomic action: fields and trees land together or not at all |

## Our design

### The fill in the form (web)

1. **Fill in from another locale** (globe icon, on the create-locale screen and on an existing
   translation's Draft tab; hidden on the Published tab; disabled when the document has no other
   locale) → Strapi's dialog and words → **Yes, fill in**.
2. The form reads the source locale's draft (or only row) record and sets every entry field in
   the form (title, description, slug, content, …; dirty, not saved). It runs 02's `check_uid`
   on each slug, so a slug taken in the target locale shows "already used" under the field now.
3. The component and block fields switch to a **pending copy**: each shows the source's tree
   read-only (04/05 form components in read-only mode over the source rows), with the note
   "Copied from English (en) when you save" and **Undo fill** (restores the form). They are not
   editable until the save; the form records `fill = { from_locale, filled_at }` (the time the
   source was read).
4. Save, with a fill pending → `save_filled_translation` (below), one call; without one → 02's
   ordinary save (record writes). After the save the trees are ordinary editable components
   again.

### `action/create_translation.yaml` (new; `kind: script`, `atomic: true`, label "Create locale", icon `Languages`)

The create-locale screen's Save, with or without a fill.

- params: `type`, `document_id`, `locale`, `values` (optional object of fields), `from_locale`
  (optional), `filled_at` (optional timestamp). Returns `id: int`, `components: int`,
  `source_changed: bool`.
- Checks, nothing written before they pass:
  1. role as `create_entry` (super_admin, editor, author; desktop), then
     `content::may_write_locale(session, locale)` (`for-chunk-09.md`).
  2. `is_type`; `is_localized(type)` else `fail(type_name + " isn't translated")` (`logo
     isn't translated`); `unknown_field(t, values)`.
  3. `is_locale(h, locale)` else ``Unknown locale `de` ``; no row of the document at all →
     `The entry to translate no longer exists`; a row in `locale` already → `This entry already
     exists in French (fr)`.
  4. `from_locale` given: configured, ≠ `locale` (`Pick another locale to fill in from`), and the
     document has a draft (or only row) there, else `This entry has no French (fr) version to
     fill in from`.
- Writes:
  1. the row: bool defaults as `create_entry`; with `from_locale`, every field **not in
     `values`** from the source draft (the desktop and scripts send no form); `values` on top
     (the web sends every field the user kept or edited; a cleared field is sent as `()`).
     `document_id`, `locale`; inserted (a draft on D&P types; on the others the only row,
     published at once by 02's `normalise`). A taken slug is refused by the uid hook (`Slug
     "orbite" is already used by another article in French (fr)`), under the field.
  2. with `from_locale`: `copy_tree(h, t, source.id, new_id, false)` (fresh stamps: new
     content). Relations (03, paused): the source's links mapped to the same documents in
     `locale`, missing ones dropped (a `dropped_links` count then). Media (08): copied.
  3. `source_changed` = `filled_at` given and `tree_latest(source) > filled_at` (someone changed
     the source between the fill and the save; the copy is the source **at Save**; the web
     says "English (en) changed after you filled in; the latest version was copied").
  4. the `translation` row `<type>:<document_id>:<locale>` (`worklist-and-outdated.md`):
     `source_locale` = `from_locale` or the default; not marked (`source_updated_at: ()`);
     `snapshot` = the source's values at Save when filled, else `()`.
- Single types use it too (the document id is the type's).

### `action/save_filled_translation.yaml` (new; `kind: script`, `atomic: true`, label "Save filled-in translation", icon `Globe`)

The Save of an **existing** translation's form after a fill.

- params: `type`, `document_id`, `locale`, `from_locale`, `values`, `filled_at`. Returns
  `components: int`, `source_changed: bool`.
- Checks as `create_translation` 1–4, except the target draft must exist (`This entry has no
  Spanish (es) version yet`), plus 02's owner rule on it (an author fills only their own: `You
  may only change your own entries`).
- Writes: the target **draft** (the published row is untouched) patched with `values` (fields
  not in `values` from the source, as above); its trees replaced: `delete_tree(component_tree(
  target))`, then `copy_tree(source → target, false)`. `translation`: `source_locale =
  from_locale`, `snapshot` = the source at Save; `source_updated_at` stays (filling is not
  translating). On a D&P type the target then reads Modified and is published as usual.

### Edit view (web, `pages/EditView.tsx`)

- `LocalePicker` in the header becomes the switcher: options from `db.locales` (default first);
  each locale's status from one collection, `db.<entity>.where({ document_id, is_list_row: true
  })`; a missing locale → ➕ "Create French (fr) locale"; an outdated translation a small
  "Outdated" mark from `translation_todo`.
- Missing locale → `CreateTranslationScreen` (replaces `Missing`'s "Translations arrive with
  chunk 07"): 02's create form for that locale with the globe icon; Save →
  `create_translation` (with the fill when one is pending); then the edit view. Components the
  user added before the first save (no fill) are written after it, as 02's create screen does.
- Existing translation: the globe icon as above; Save as above.
- ⌘K and the list's "Create new entry" are unchanged (new documents).

### Delete one locale version (01, verified)

`action/delete_entries.yaml` with `locale` already deletes exactly that locale's draft and
published rows and their trees, all or nothing, with 01's owner rule; the web offers "Delete
entry (French (fr))" and "(all locales)" in both menus. 07 adds one step: delete the
`translation` rows of the deleted (document, locale) pairs (all of the document's with
`all_locales`); rows whose `source_locale` was the deleted locale fall back to the default.
Deleting the default locale's version is allowed (Strapi allows it); the other locales then
have no source.

## How it is checked

- Scenarios `create-empty` (and its fill-save), `create-filled`, `fill-existing`,
  `delete-one-locale`.
- Browser: switcher on an article with en and fr; "Create French (fr) locale" on a testimonial
  (en only); Fill in from English: fields filled, trees shown as pending copy, Undo fill, Save;
  a taken slug flagged before Save; the "changed after you filled in" notice (edit English in a
  second tab between fill and Save).

# 07 Translations (i18n): features

Localized: every type except `logo` and `redirection`. One row per document × locale (× draft /
published on D&P types), sharing `document_id`; default locale en; seed locales en, fr.
Specced 2026-12-16 from Strapi 5.66 (`packages/plugins/i18n`, `core/content-manager` admin,
`core/core/src/services/document-service/internationalization.ts`) and the reference Postgres
(`i18n_locale`, `strapi_core_store_settings.plugin_i18n_default_locale`, `articles`, `products`).
The reference admin shows the register screen; the screens to confirm are listed in Q6.

Built 2026-12-16 (implementer). Where the build differs from the notes:
- A locale's code is checked by `add_locale` (the desktop's "Add new locale"), not by the
  `locale` table's hook: an insert's hooks don't see the id column's value (FEEDBACK.md). The
  hook still checks the display name, refuses deleting the default and a locale with entries.
  The `locale-settings` scenario's first step calls `add_locale`.
- The scenario's `orbit_fr_tr` / `starter_fr_tr` vars are `vista:` instead of `record:` (a
  `record:` var needs its row in the fixtures; these rows are created by the scenarios).
- `translation_todo.state` also has `no_source` (the Rhai rule's fifth state).
- Desktop: row actions "Create locale…", "Compare with the source", "Mark as translated" on the
  10 localized pages (the notes said toolbar entries; a row knows its type, document and locale);
  Settings → Locales, Locale settings, Translations (worklist grid and the records).
- Web extras the notes imply: "Translate side by side" and "Mark as translated" (⋯) in the edit
  view header of a non-default locale; `?fill=en` on the edit view opens a missing locale's create
  screen already filled in (the worklist's and the side-by-side screen's "Fill in from …").

Notes: `notes/locales.md` (locale table, default, refusals, deleting a locale, what reads the
list), `notes/create-and-fill.md` (create a translation, fill in from another locale, the edit
view's locale switcher), `notes/multi-locale-publish.md`, `notes/worklist-and-outdated.md` (the `translation` table,
"outdated", the translator's worklist), `notes/side-by-side.md` (ours), `notes/for-chunk-09.md`
(locale rights). Scenarios: `scenarios/translations.yaml` with fixtures in `scenarios/fixtures/`
(moved to `tests/scenarios/translations.yaml` and `tests/fixtures/`). Seed:
`seed/locale.json`, `seed/locale_settings.json`.

| feature | frontend | backend | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| Locales as data: add, rename, list (Strapi's Settings → Internationalization) | desktop `locales` page (binder) | `controllers/locales.ts`, `services/locales.ts`, `validation/locales.ts` | `i18n_locale` → `locale` | built | translations#locale-settings | locales.md |
| The default locale: one setting; new entries, the list and the locale picker start there; it can't be deleted | desktop `locale_settings` form; web reads `is_default` | `setDefaultLocale`, core store `plugin_i18n_default_locale` | `locale_settings` | built | translations#locale-settings | locales.md |
| Delete a locale: all its entries (every type, with their trees) go with it; never the default | desktop row action | `services/locales.ts:deleteFn`, `deleteAllLocalizedEntriesFor` | | built | translations#locale-settings | locales.md, Q7 (answered) |
| A locale that isn't configured is refused on every write | | `validate-locale-creation.ts`, `getValidLocale` | hook | built | translations#refuse-unconfigured-locale | locales.md |
| List locale picker reads the configured locales (exists, wire it) | list header | `LocalePicker.tsx` | | built | (read; checked in the browser) | locales.md |
| "Available in" column (exists) | list | `LocaleListCell.tsx` | `locales` expr | built (01) | | locales.md |
| Menu dots per locale follow the configured locales | menu | | `waiting_by_type` | built | (read) | locales.md |
| Edit view locale switcher: each locale with its status, "Create French locale" for missing ones | edit header | `CMHeaderActions.tsx:LocalePickerAction` | | built | (read) | create-and-fill.md |
| Create a translation, empty | create-locale screen, Save | `POST ?locale=` | new row, same `document_id` | built | translations#create-empty | create-and-fill.md |
| Fill in from another locale: fills the form only; Save stores the fields and copies the source's component and block trees on the server (create-locale screen and existing translations) | header globe icon, confirm, trees shown as pending copy | `fill-from-locale.ts`, `FillFromAnotherLocaleAction` | row + tree copies at Save | built | translations#create-filled, #create-empty (fill-save), #fill-existing | create-and-fill.md, Q2 |
| Non-localized (shared) fields | | `syncNonLocalizedAttributes`, `UnlockSharedFieldsAction` | | won't (Q1: LaunchPad has none; every field is per locale, `uid` included, as in Strapi) | | questions.md Q1 |
| Publish several locales of an entry at once (all or nothing) | edit panel "Publish Multiple Locales" modal | `BulkLocaleAction`, `publishMany` | | built | translations#multi-locale-publish | multi-locale-publish.md |
| Unpublish several locales at once | edit panel "Unpublish Multiple Locales" modal | `unpublishMany` | | built | translations#multi-locale-publish | multi-locale-publish.md |
| Delete one locale version (exists in 01; verified) and its translation record | list row ⋯, edit ⋯ "Delete entry (French (fr))" | `DeleteLocaleAction` | | built (01; 07 adds the `translation` cleanup) | translations#delete-one-locale | create-and-fill.md |
| Translation record per target: source locale, when translated, the source at that moment (ours) | | | `translation` | built | translations#outdated | worklist-and-outdated.md |
| "Outdated": the source changed (fields or trees) since the translation was last marked (ours) | worklist, switcher, side-by-side | | stamp + row count | built | translations#outdated | worklist-and-outdated.md |
| Mark as translated (ours) | side-by-side, edit header | | `translation` upsert | built | translations#outdated | worklist-and-outdated.md, Q5 (answered: explicit) |
| Translator worklist: missing, not translated, outdated, per locale (ours; 09's translator queue builds on it) | `/content-manager/translations` | | `translation_todo` query table over `localized_entry` view | built (approved mockup `mockups/worklist.approved.png`) | (read; checked live) | worklist-and-outdated.md |
| Side-by-side translation: source beside target field by field, components and blocks included, what changed in the source since the last translation (ours, accepted extra) | `/…/:documentId/translate` | | `translation.snapshot` | built (approved mockup `mockups/side-by-side.approved.png`) | translations#outdated (the diff action) | side-by-side.md |
| Live: locales, the worklist, the switcher's statuses | web | | `notify` on `locale`, `locale_settings`, `translation` | built | (browser) | locales.md, worklist-and-outdated.md |
| Locale rights hooks for chunk 09 (translators per locale) | | `permissions/engine.ts`, `actions.ts` | | built (hooks only) | | for-chunk-09.md |
| Relations per locale on create/fill (mapped to the same documents; missing targets dropped) | | `fill-from-locale.ts:resolveRelationsForLocaleBatch` | link tables | postponed | | waits for 03 (paused); create-and-fill.md |
| Media per locale on create/fill | | | | postponed | | waits for 08 |
| Strapi AI translations | | `ai-*` | | won't (Around the request) | | chunks.md |

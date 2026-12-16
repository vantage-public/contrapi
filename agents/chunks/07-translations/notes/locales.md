# Locales: the table, the default, refusals, deleting a locale

Strapi's Settings → Internationalization page, rebuilt as desktop data (the decision in
`chunks.md`: "Locales settings: a `locale` binder"), and everything that today hard-codes
`["en", "fr"]`.

## What Vantage already does

- The settings screen: a desktop binder page over `locale` (list, Add, edit the name, row
  actions) and a form over the one `locale_settings` row. Nothing to build but two page files.
- One rule for every writer: table hooks on `locale`, `locale_settings` and the content tables
  (`vantage-queries/references/hooks.md`); hooks can read other tables, so "is this locale
  configured" is a read in `validate`.
- Several writes as one: `delete_locale` is a `kind: script` with `atomic: true`.
- Live: `notify: true` and the `app_notify` trigger (01) on the new tables; the web's `locales`
  entity is `load: instant`, so a locale added on the desktop appears in every picker at once.
- Read-only for clients: the API entity's `deny:` (no web screen writes locales).

## What the user sees in Strapi

Settings → Internationalization (`/admin/settings/internationalization`): a table of locales
(ID, Display name, Default locale, edit and delete icons), "Add new locale" (a modal: Locales =
a pick from Strapi's ISO list, which fills the Display name "French (fr)", max 50; Advanced
settings: "Set as default locale"). Edit opens the same modal without the code. Delete asks
"Are you sure you want to delete this locale?" and is not offered on the default locale.

## What the original's code does

- `i18n_locale` (reference Postgres): `id`, `document_id`, `name` ("English (en)", "French
  (fr)"), `code` ("en", "fr"), timestamps; it is itself a content type. The default is **not**
  a column: core store key `plugin_i18n_default_locale` = `"en"`
  (`services/locales.ts:getDefaultLocale`, `setDefaultLocale`).
- `validation/locales.ts`: `code` one of the ISO list (`allowedLocaleCodes`), required; `name`
  max 50; `isDefault` sets the store key after create or update.
- `controllers/locales.ts:deleteLocale`: refuses the default ("Cannot delete the default
  locale"); `services/locales.ts:deleteFn` then `deleteAllLocalizedEntriesFor({ locale })`: a
  `deleteMany` on every localized table (with a `FIXME`: components and links are left
  behind).
- `initDefaultLocale`: an empty install gets en as the default.
- `controllers/validate-locale-creation.ts` / `content-types.ts:getValidLocale`: a create with
  an unknown locale fails "This locale doesn't exist"; no locale means the default.
- After a locale is created or deleted, the super admin's permissions are re-synced to cover
  every locale (`syncSuperAdminPermissionsWithLocales`). Chunk 09's.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| Deleting a locale leaves its component rows and relation links behind (`FIXME` in `deleteAllLocalizedEntriesFor`) | `delete_locale` deletes each row's component and block trees too, in one transaction |
| The default locale lives in a key-value store, apart from the locales it names | `locale_settings.default_locale` references `locale.code`; a hook refuses an unknown code |
| The list of locales repeated in the admin bundle, the server and (ours, today) `lib/content.rhai`, `waiting_by_type.yaml` and `contentTypes.ts` | one table; every reader reads it |

## Our design

### `table/locale.yaml` (new)

| column | type | notes |
|---|---|---|
| `code` | string, `[id, mandatory]` | "en", "fr", "pt-BR"; never changes (it is the id, and every content row stores it) |
| `name` | string, `[title, mandatory, searchable]` | "French (fr)", as Strapi stores it; max 50 |
| `is_default` | bool, `expr:` | `code = (SELECT default_locale FROM locale_settings WHERE id = 1)` |
| `entry_counts` | string, `expr:` | "3 articles, 9 categories, …" in this locale (`delete_locale`'s confirm, below) |
| `created_at`, `updated_at` | timestamp | stamped by `normalise`; pickers order by `created_at` with the default first |

Hooks (`lib/content.rhai` functions `locale_problem(record)` and `locale_delete_refusal(h,
code, settings)`; messages binding):

- `validate`: code matches `^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|[0-9]{3}))?$` else
  ``Locale code `Français` isn't valid; use a code such as fr or pt-BR``; name required
  (`Display name is required`) and at most 50 characters (`Display name can have at most 50
  characters (this has 61)`, 02's wording).
- `before_delete`: the default → `The default locale can't be deleted`; any content row in
  that locale (a `count()` per localized table) → `French (fr) still has entries; delete it
  with Delete locale`. `delete_locale` removes the rows first, so the hook passes for it.

Plain schema: `CREATE TABLE locale (code TEXT PRIMARY KEY, name TEXT NOT NULL, created_at,
updated_at)`, the `app_notify` trigger. No foreign key from the content tables (their `locale`
is also NULL on logo and redirection; the hook below is the rule).

Q8 (decided): a format check, not Strapi's ISO list; the display name is typed ("German (de)").

### `table/locale_settings.yaml` (new)

One row, `id = 1` (int, `[id]`), `default_locale` (string, `references: locale`, label
"Default locale"). `deny: { actions: [insert, delete] }` (the row is seeded). Hook `validate`:
the code must be a `locale` row → ``Unknown locale `de` ``. Changing the default is one patch on
the desktop form: nothing to keep in sync (Strapi's two writes, store key and flag, are one
value here).

### `lib/content.rhai` changes (names binding)

`locales()` and `default_locale()` become table reads; helpers can't call `table()`, so they
take the handle map `h` the actions already build (add `locale` and `locale_settings` to it, e.g.
`content_handles()` in each action body, or add both keys to `walk_tables()` callers):

- `locales(h)`: the codes, default first, then by `created_at`.
- `default_locale(h)`: `h.locale_settings.get(1).default_locale`.
- `is_locale(h, code)`; `locale_name(h, code)`: the row's `name` ("French (fr)"), or the code.
- Every caller of the old functions switches (create_entry, clone_entry, uid messages
  "already used by another article in French (fr)", publish_problem, …). Messages that said
  "in French" now say "in French (fr)": the scenario texts that assert them use substrings that
  still match only if they stop before the name; the implementer updates the asserts that
  break.

### Refusing a locale that isn't configured

`content::validate` (every content table, every writer, the desktop too: it is data integrity):
on a localized type, `record.locale` must be `is_locale(h, …)` → ``Unknown locale `de` ``; on
logo and redirection it is forced to NULL (01, unchanged). The hook gets the two handles
(`table("locale")`, `table("locale_settings")`) beside `table(t)`. `create_entry`'s existing
check uses the same function and message.

### `action/delete_locale.yaml` (new; `kind: script`, `atomic: true`, label "Delete locale", icon `Trash2`)

- params `code`; returns `deleted: int` (content rows), `components: int`, `translations: int`.
- Desktop only: `!session.is_desktop()` → `fail("Locales are managed on the desktop")` (the API
  doesn't list it either).
- Unknown → ``Unknown locale `xx` ``; the default → `The default locale can't be deleted`.
- For each localized type: the rows in that locale (drafts and published), their trees
  (`component_tree`), rows deleted, then the trees (`delete_tree`), as `delete_entries` does.
  `translation` rows with that `locale` deleted; rows whose `source_locale` is it get
  `source_locale: ()`, `source_updated_at: ()` (they fall back to the default locale as source
  and read "not translated"). Then the `locale` row.
- Desktop row action on the `locales` page, behind a confirm (Q7, answered) that names the
  counts: "Delete French (fr)? These entries in French are deleted too: 3 articles, 9
  categories, 7 FAQs, 2 pages, 4 plans, 5 products, … This can't be undone." The counts come
  from a column on `locale`, `entry_counts` (string, `expr:`: per localized table the number of
  documents with a row in that locale, joined as "3 articles, 9 categories" with the zero ones
  left out, or "No entries"), read by the confirm's `${row.entry_counts}`; also shown as a column
  "Entries" on the page. Two-step on purpose: a `kind: confirm` action (`confirm_delete_locale`,
  danger) then `delete_locale`, as 01's `confirm_delete_entry`.

### What reads the locales

- **API** (`api/admin.yaml`): entity `locales` (observe `locale`, columns `code, name,
  is_default`, `deny: { actions: [insert, update, delete] }`, `api: { load: instant }`).
- **Web**: `contentTypes.ts` `LOCALES` and the `?? "en"` fallbacks in `filters.ts`,
  `EditView.tsx`, `ContentManagerHome.tsx`, `CommandPalette.tsx` read `db.locales` (a
  `useLocales()` hook: `{ locales, defaultCode, name(code) }`). A `?locale=` that isn't
  configured redirects to the default (Strapi's `LocalePickerAction` effect). `LocalePicker`
  shows `name` only (it already holds the code).
- **`waiting_by_type`** (menu dots): its literal `let locales = ["en", "fr"]` becomes a SQL
  cross join with `locale` (`SELECT code FROM locale`), and `postgres.listen` adds `locale`.
  The rest of its rule is unchanged.
- **Desktop**: `page/locales.yaml` (binder, row action `delete_locale`), `page/locale_settings.yaml`
  (record form), both in the menu under Settings.

### Seed

`seed/locale.json` (en "English (en)", fr "French (fr)", Strapi's timestamps) and
`seed/locale_settings.json` (`{ id: 1, default_locale: "en" }`). `tests/make_seed.py` loads them
before the content rows. Scenario fixture `scenarios/fixtures/locales.json` (en default, fr,
es with no entries): **every existing scenario file adds `locales` to its `fixtures:`** once the
hook reads the table, or their content writes fail "Unknown locale".

## How it is checked

- Scenario `locale-settings`, `refuse-unconfigured-locale`.
- Browser: add "German (de)" on the desktop; the web list's locale picker and the edit view's
  switcher offer it without a reload; the menu dots show a German row; delete it again.
- `run_data_script`: `table("waiting_by_type").list()` has a row per type × configured locale.

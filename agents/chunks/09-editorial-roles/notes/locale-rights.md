# Languages per person (translators, and editors or reviewers limited to some locales)

Revised 2026-12-16: several roles per person (Q2); translators publish their languages (Q6);
the language checks live in the one editorial rule (own-entries.md), not a rule of their own.

## What Vantage already does

- A list session field (`locales: { list: true }`) reads as an array, empty when unset, in rule
  scripts, `when:` gates and bodies (`session.locales.contains("fr")`);
  `vantage-application-settings/references/sessions-and-audit.md`, `fields.<f>.list`.
- A datasource rule keyed on `locale` guards every table with a `locale` column; its write
  checks see `record` and `stored`, a delete the stored row. The desktop skips it.

## What Strapi does

Each content-manager permission on a localized type carries `properties.locales`
(`plugins/i18n/server/src/services/permissions/sections-builder.ts`, `actions.ts`); the engine
adds `locale IN (locales)` (`engine.ts` `willRegisterPermission`): `null` = all, missing or `[]`
= none; Super Admin skips it. The list is per permission, so per role: a custom "Translator FR"
role has Read on every locale and Create, Update, Publish on `fr`. The admin reads them as
`useI18n` `canCreate/canRead/...` lists and greys the locale picker entries the user can't use.

## Today (07)

`lib/content.rhai` 130-134: `may_read_locale` → `true`, `may_write_locale` → `true`,
`may_publish_locale` → `may_publish(role)`; called by `translation_diff`, `create_translation`,
`save_filled_translation`, `mark_translated`, `delete_entries`, `content::validate`,
`entry_refusal`, `publish_entries`, `unpublish_entries`, `discard_draft`.

## Our design

### Where the languages live

`admin_user_locale` (people datasource): `id`, `user_id` → `admin_user`, `locale_code` (must be a
configured locale: `validate` hook reading `table("locale")`; `UNIQUE (user_id, locale_code)`).
Not a comma-joined column; named `locale_code` so the editorial rule (keyed on `locale`) never
guards it. Session field `locales: { list: true }`, filled at sign-in (user-admin.md).

### What the languages limit

| role | limited by the person's languages |
|---|---|
| translator | always; no languages = no writes ("You have no languages assigned; ask an administrator") |
| editor, reviewer | when the person has any languages |
| author | never (their limit is ownership; Strapi's Author has every locale) |
| super_admin | never |

One list per person. With several roles, each role applies its own limit and the person gets the
union (roles-and-rights.md): Theo (author + translator `[fr]`) changes his own entries in any
language and anyone's French version; he publishes French only.

Reads stay open to every language for everyone (Q5): translators read the source beside the
target (07 side-by-side).

### The checks

- **Boundary:** the editorial rule's `may_write` / `may_delete` (own-entries.md): `editor &&
  lang_ok`, `translator && locale in mine`, `author` without a language test.
- **Early, named refusals in action bodies:** 07's helpers, rewritten over the lists
  (roles-and-rights.md, `lib/content.rhai`): `may_write_locale(session, locale)`,
  `may_publish_locale(session, locale)`, `may_read_locale` → `true`. The bodies say "You may not
  publish entries in German (de)" before writing; the rule is what holds.
- Hooks stop calling them (`content::validate`, `entry_refusal`).

### Translators publish their languages (Q6)

`publish_entries` / `unpublish_entries` call `may_publish_locale(session, l)` for every
language in the call: a translator `[fr]` publishes and unpublishes French versions; a call
naming English fails whole ("You may not publish entries in English (en)"). The rule lets the
translator write the French published row (it's in their language), so translators need no
rule exception (reviewers do). 06's `publishing` exception `when:` includes `translator`.
They get the To publish queue limited to their languages (worklists.md).

### The worklists

`translation_todo` and the To publish queue: the web asks for `locale in session.locales` for
people with languages (convenience, not access: everyone reads every language).

### The locale picker in the web

Every language listed (reads are open); languages the person can't write are marked "read
only", and Create / Translate / Publish are absent there (from `$actions`).

## Anti-patterns

- Strapi: a missing `locales` silently means none. Ours: explained, per role (table above).
- Strapi: five locale lists per role that drift apart. Ours: one per person.

## How it is checked

Access tests (`scenarios/access/article.yaml`, `translation.yaml`): Fran patches French, is
refused on English; Theo patches his English entry and Edna's French one, is refused on Edna's
English one. Scenarios `translator-*`, `author-translator-*`.

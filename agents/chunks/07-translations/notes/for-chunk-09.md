# Locale rights: what chunk 09 plugs into

Translators work in some locales only (Strapi: every content-manager permission carries a
`locales` property, `i18n/server/src/services/permissions/` `sections-builder.ts`,
`actions.ts`, `engine.ts`; the admin's `useI18n` exposes `canCreate`, `canRead`, `canUpdate`,
`canDelete`, `canPublish` as lists of codes). 07 builds no roles; it makes every locale-scoped
operation pass through one place that 09 fills.

## What Vantage already does

- Roles as session fields and datasource rules (`vantage-queries/references/roles.md`); an
  API `scope` per principal; access tests (`access_test_run`).

## The hooks (names binding; today they return what 06 already enforces)

In `lib/content.rhai`, each taking the action's `session` (hooks pass their `session` map):

| function | today | called by |
|---|---|---|
| `may_read_locale(session, locale)` | `true` | `translation_diff`, the worklist (09 also narrows the entities) |
| `may_write_locale(session, locale)` | `true` (the role and owner checks stay where they are) | `create_translation`, `save_filled_translation`, `mark_translated`, `delete_entries` per locale, `content::validate` and the component hooks on every write |
| `may_publish_locale(session, locale)` | `may_publish(session.role)` | `publish_entries`, `unpublish_entries` (`discard_draft` uses `may_write_locale` instead: authors may discard their own drafts; coordinator 2026-12-16) |

Every action that touches a locale names it explicitly (`locale` / `locales` params), so a check
per code is always possible; no action writes "all locales" without listing them first
(`delete_entries` with `all_locales` reads the document's locales and checks each).

## What 09 still needs to decide

- Where a translator's locales live: a session field `locales` (codes) from the person's row,
  read by the three functions and by entity scopes (`locale` is a column of every content row).
- Component and block rows have no `locale` column; a scope on them goes through
  `entry_type`/`entry_id` (06) to the entry's locale, or 09 stamps `locale` on them at insert as
  06 stamps `entry_type`. Flagged, not decided.
- The worklist per translator: `translation_todo` scoped to their locales.

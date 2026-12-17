# The translation record, "outdated", and the translator's worklist (ours)

Strapi has no notion of a translation being behind its source: a translator compares locales by
eye. Chunk 09 plans "a translator's queue (entries missing a locale or changed in the default
locale since)"; the accepted extra (side-by-side, `side-by-side.md`) needs "what changed in the
source since the last translation". Both rest on one record per translation.

## What Vantage already does

- Computed reads for lists: a query-sourced table (`rhai:` on Postgres) with `postgres: listen`
  for live re-reads (06's `waiting_by_type` pattern). Query scripts can't import `lib/`, so the
  type lists are literals there, as in `waiting_by_type`.
- 06's tree stamp: every component and block row stamps `updated_at` on each write and carries
  `entry_type` / `entry_id`; the view `entry_tree_row` unions them. "The latest change anywhere
  in an entry" is already a read (`content_updated_at`).
- Upserts in actions, `now()`, `session.user_id`.

## How we know a translation is outdated: the choice

| | stored per target | "outdated" read | "what changed" | verdict |
|---|---|---|---|---|
| A. a `translated_from_updated_at` stamp | the source's tree stamp when translated | source stamp > stamp (one SQL compare, per row, live) | no: only *that* something changed | cheap, coarse |
| B. a hash per field | a map field → hash of the source value | recompute hashes of the source (Rhai, every read; not in SQL) | which fields, not the old text | can't drive a SQL worklist; can't show the old text |
| C. a snapshot of the source | the source's localized values when translated | compare with the source now (Rhai) | which fields **and** the old text, so the view can show old → new | the diff the side-by-side view needs |
| **A + C, one row** | stamp + row count for lists, snapshot for the diff | A in SQL (worklist, switcher) | C in the `translation_diff` action | **chosen** |

A alone can't say what changed; B and C alone can't be read by a SQL list. A removal in the
source tree moves no stamp, so A also stores the source's tree **row count** (06's
`status` rule: newer stamp or different count). A stamp that moved without a localized change
(a reverted edit) reads outdated in the list; the diff then says "No translated field changed
since the last translation" and one click marks it up to date.

The rule exists twice: in SQL (`translation_todo`) and in Rhai (`content::translation_outdated`,
used by `translation_diff` and the scenarios, which can't compute query tables). Both are the
three lines below; the implementer checks they agree on the seed with one `run_data_script`.

## Our design

### `table/translation.yaml` (new)

One row per (type, document, target locale) that exists or existed.

| column | type | notes |
|---|---|---|
| `id` | string, `[id]` | `<type>:<document_id>:<locale>` |
| `type`, `document_id`, `locale` | string | the target |
| `source_locale` | string, `references: locale` | the locale it is translated from; `()` = the default locale |
| `source_updated_at` | timestamp | the source's tree stamp (`content_updated_at` of its draft or only row) when last marked translated; `()` = never marked |
| `source_rows` | int | the source's tree row count then |
| `snapshot` | string (JSON text) | the source's localized values then, by path (`side-by-side.md`); `()` = unknown |
| `translated_at` | timestamp | when marked |
| `translated_by_id` | string, references `admin_name` (as `name` `translated_by`) | who marked |

`deny: { actions: [insert, update, delete] }` is **not** used (actions must write it); the API
entity isn't served at all (the worklist and the diff action are). Desktop: a read-only binder
page for debugging. `notify: true` (trigger).

### "Outdated" (binding)

For target `(type, document, locale)` with translation row `tr` and source draft-or-only row `s`
in `coalesce(tr.source_locale, default)`:

- no target row → **missing** (only listed for documents whose source exists);
- `tr` absent or `tr.source_updated_at` is `()` → **not_translated**;
- `s` absent → **no_source**;
- `tree_latest(s) > tr.source_updated_at` or `tree_rows(s) != tr.source_rows` → **outdated**;
- else **up_to_date**.

`lib`: `tree_latest(h, t, row)`, `tree_rows(h, t, row)` (over `component_tree`),
`translation_state(h, t, document_id, locale)` → one of the five,
`translation_outdated(...)` → bool.

### `action/mark_translated.yaml` (new; `kind: script`, `atomic: true`, label "Mark as translated", icon `CheckCheck`)

- params `type`, `document_id`, `locale`, `from_locale` (optional: the source; default
  `tr.source_locale`, else the default locale). Returns `translated_at: timestamp`.
- Refusals: `locale` is the source → `English (en) is the source; pick a translation`; no
  target draft → `This entry has no French (fr) version yet`; no source → `This entry has no
  English (en) version to translate from`; role and owner as for editing the target
  (`may_change`), `may_write_locale`.
- Upserts `translation`: `source_locale`, `source_updated_at = tree_latest(s)`,
  `source_rows = tree_rows(s)`, `snapshot = translation_values(h, t, s)` as JSON,
  `translated_at = now()`, `translated_by_id = session.user_id` (desktop: `()`).
- Q5 (answered): explicit marking (a button), not every save of the target. Q3 (decided): the
  source is the locale the translation was filled in or marked from, else the default.

### The worklist: `localized_entry` view + `table/translation_todo.yaml` (query table)

- `localized_entry` (Postgres view, `tests/schema.sql`, plain `UNION ALL` like 06's
  `entry_tree_row`): `type`, `id`, `document_id`, `locale`, `published_at`, `updated_at`,
  `label` (the type's title column) for the 10 localized tables. FEEDBACK.md's existing "no
  UNION in the SQL builder" entry covers it. `table/localized_entry.yaml` read-only, no page.
- `translation_todo` (`postgres: rhai:`): for every source row (draft or only row, literal D&P
  list as in `waiting_by_type`) in the default locale × every other configured locale, left
  joined to the target's draft-or-only row and its `translation` row (and, when
  `tr.source_locale` is set, that locale's row as the source): columns
  `key` (id, `<type>:<document_id>:<locale>`), `type`, `document_id`, `locale`, `title` (the
  source's label), `target_title`, `state` (enum `missing`, `not_translated`, `outdated`,
  `up_to_date`; label "Translation"), `source_locale`, `source_updated_at` (the source's tree
  stamp now, via `entry_tree_row`), `translated_at`, `translated_by_name`. `postgres.listen`:
  the 10 content tables, every component and block table, `translation`, `locale`,
  `locale_settings`.
- API entity `translation_todo` (read-only, `filter: [type, locale, state, document_id]`,
  default sort `-source_updated_at`).

### Web: the worklist page (`/content-manager/translations`, ours)

Q4 (decided): a "Translations" entry in the Content Manager's left menu, with a count dot per
locale. Tabs per non-default locale; chips Missing / Not translated / Outdated (counts from the
collection's `total`); a content-type filter; rows: content type, title (source), state badge,
"Source changed 3 h ago", "Translated … by …". A row opens the side-by-side view; a Missing row
opens it too, in its empty state ("No translation yet" with **Create** and **Fill in from English
(en)**: the create-locale form, `create-and-fill.md`). Live. Chunk 09 narrows it to the
translator's locales. Wireframe: `mockups/worklist.html`.

### Seed

`tests/make_seed.py` writes a `translation` row for every seeded non-default row: source en,
`source_rows` = the en tree count, `source_updated_at` = the en tree stamp if the target
draft's `updated_at` is at least as new, else the target draft's `updated_at` (so en changes
made after the last French edit show as outdated, as the reference article
`oqtq05m9iz4bryv5ryjf5wz2` would: en edited 2026-02-20, fr 2024-09-12); `snapshot` `()`.

## How it is checked

- Scenario `outdated` (marking, a source edit, a component removal).
- `run_data_script`: `translation_todo` rows for `article` / `fr` against
  `translation_state(...)` per row (the two copies agree); `query_stats` on the worklist page.
- Browser: edit an English article's title; the worklist's French row turns Outdated live.

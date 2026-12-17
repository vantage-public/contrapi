# History on the desktop

## What Vantage already does

- A `binder` page over a table: list, search, filters, sort, Details form, Delete; a row
  action `navigate:` opens another page with arguments; a grid with
  `observe: { script: 'scenery("…").where(…)' }` narrows it
  (`vantage-components`, `vantage-queries/references/audit-trail.md` §4).
- Row and toolbar actions by key, `kind: confirm` before a write.
- The desktop's own session has full access (agents/README.md: the desktop admin is never
  restricted), so it reads every version and may restore or delete any.
- Desktop record edits (binder Details, Add) are plain writes: they get no version of their own
  (no background worker, Q5); the entry is versioned at its next publish, restore or web save.

## What Strapi does

Nothing outside the admin's History page (desktop admins don't exist in Strapi).

## Our design

- **`page/history.yaml`**, menu entry **Content history** in the admin section of
  `menu/left.yaml`: a `binder` over `history_version`, `default_sort: -taken_at`, filters
  `entry_type`, `locale`, `event`, `status`, `author_name`; columns: When (`taken_at`,
  relative), Type, Document, Locale, Status (06's colours), What (`event`: created, saved,
  published blue/green as 06's palette, restored, discarded, unpublished), By (`author_name`),
  Changed (`changed_fields`), Expires (`expires_at`, empty = current). `data` only in Details
  (read-only JSON text). Searchable: `document_id`, `author_name`, `changed_fields`.
- Row actions on it:
  - **Restore** → a confirm ("Replace the draft of this entry with this version?"), then
    `actions.restore_version(#{ version_id: row.id })`; toast "Version restored".
  - **Open entry** → `navigate` to that type's page, filtered to the document.
  - Delete stays the binder's own (break-glass, retention.md).
- Toolbar on it:
  - **Purge expired history** → a confirm naming how many, then `purge_expired_history`;
    toast "N expired versions deleted" (retention.md).
  - **Record first versions** → `record_history_baseline`; toast "N entries recorded" (run once
    when history is switched on; snapshots.md).
- On each of the 12 content pages, a row action **History** → `navigate: history` with
  `args: { type: row's type, document_id: row.document_id, locale: row.locale }`; the history
  page narrows by the args when present (`observe: { script }` with `.where`), and its title
  reads "History of <title>" then.
- No custom desktop view: preview and diff are the web's; the desktop shows the stored JSON.

## How it is checked

- `ui_navigate` to the page; `run_data_script` reads `history_version` as the desktop and as an
  assumed author (only their entries' versions); `ui_interact` runs Restore on a version and
  the draft row changes; the two toolbar entries run and report their counts.

# Retention: how long versions are kept

Revised 2026-12-17 after the user's answers: 90 days (Q6), applied to new versions only; no
background worker (Q5): expired versions go when the entry gets a new version, or from a
desktop action.

## What Vantage already does

- Application variables (`application.yaml` `variables:`), read as `app.<name>` in action
  bodies; not in table, datasource or query-table YAML.
- Desktop toolbar actions on a binder; the desktop's full access.
- Scenario tests move the clock (`clock: +91d`).

## What Strapi does

- Retention in days: the licence's value, lowered (never raised) by
  `admin.history.retentionDays`; **90 by default** (`services/utils.ts`
  `DEFAULT_RETENTION_DAYS`, `computeRetentionDays`).
- A cron job at midnight (`services/lifecycles.ts` `deleteHistoryDaily`) deletes every version
  older than that, in batches of 1000, whatever it is: an entry nobody edited for 90 days loses
  all its versions, its current one included.

## Anti-patterns

| in Strapi | what we do |
|---|---|
| A stable entry's every version expires, current one included: its History is empty | The newest version of each entry × locale never expires |
| A version expires 90 days after it was **taken**, so the "before my edit" version of an entry untouched for months is gone the night after the edit | A version expires 90 days after it **stopped being the current one** |

## Our design

- Variable `history_retention_days: { type: int, default: 90 }` in `application.yaml`. Action
  bodies read `app.history_retention_days` and pass it to `content::write_snapshot` (lib
  helpers see only their arguments). Its comment says a change applies to versions that stop
  being current afterwards; already stamped ones keep their date (Q6).
- `expires_at` (storage.md): NULL while a version is the newest of its entry × locale. When
  `write_snapshot` adds a newer one, it sets the previous newest's `expires_at = now() +
  retention days` (the only update `history_version` accepts).
- **Purge on write**: `write_snapshot` first deletes that entry × locale's versions with
  `expires_at < now()`, in the same transaction as the new version (a coalesced replacement
  too). Only that entry's versions: one small delete per write. The newest is never among them
  (its `expires_at` is NULL).
- **Desktop action `purge_expired_history`** (`kind: script`, toolbar entry **Purge
  expired history** on the desktop history page, after a confirm "Delete N expired versions?"):
  deletes every version with `expires_at < now()`, across entries, in batches of 1000 (a hook's
  and a body's `list()` stop at 1000), returns `{ purged: int }`. Not in the API. For entries
  nobody edits any more and for deleted ones.
- **Deleted entries**: `delete_entries` sets `expires_at = now() + retention` on the newest
  version of each entry × locale it deletes, in its transaction, so they become expired like
  any other; only the desktop purge removes them (no new version will come). Strapi keeps them
  for the retention too.
- The desktop admin may also delete a single version by hand (break-glass). The API denies it.

## How it is checked

- `scenarios/content-history.yaml`: `retention-on-write` (old versions go when the entry gets a
  new one after 91 days; the one just superseded stays), `purge-keeps-the-newest` (the desktop
  purge after a year leaves the newest), `deleted-entry-versions-expire`.

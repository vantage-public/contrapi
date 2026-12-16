# Performance notes

Measured 2026-12-16 on the local profile (Postgres in `composer.yaml`, seed data: 11 article
rows), web admin in Chromium at 1440 px, one signed-in editor, query log on (`query_log` /
`list_logs feed: queries`). The desktop window had a non-article page open, so the numbers are
the web admin's alone. Budgets: `vantage-app-builder` Phase 7.

## Screens

| screen | queries on open | slowest query | settled (cold / warm) | changed |
|---|---|---|---|---|
| Articles list (`/content-manager/collection-types/article`) | 3 data (window 0..10, count, menu dots `waiting_by_type`) + 2 session (`admin_session`, `admin_user` get at hello) | 7 ms (`waiting_by_type`) | 989 ms / 13 ms | nothing; within budget |
| Article edit view, before | 6 article (record, published row, next/previous window, a 1-row scan window, the client's 3-row prefix, count) + menu dots + session gets | 9 ms | not measured | — |
| Article edit view, after | 3 article (record, next/previous window, count) + menu dots; opened from the list it also re-reads the list's window once | 9 ms (record) | 850 ms / 81 ms | published date read with the draft row (`published_version_at` expr column on the 7 D&P tables) instead of a second collection; next/previous is one window (3 rows around `pos`, or the first 200 when opened by link or the list moved) instead of two |
| Save in the edit view, before | 1 update + 15 re-reads (article ×12, dots ×3) + 1 slug check; 15 s later 7 one-row windows | 22 ms (update) | — | — |
| Save in the edit view, after | 1 update + 1 slug check + 10 re-reads (article ×7, dots ×3); no delayed one-row windows | 22 ms (update) | — | fewer open collections to refresh |
| Idle, list or edit view open | 2 queries every 30 s (`admin_session` + `admin_user` get: the server re-checking the session's `valid:`), nothing else | — | — | none possible in the app (see below) |

## Chunk 04: edit views with components

Measured 2026-12-16, local profile, seed data, Chromium at 1440 px, one signed-in super admin,
query log on; the desktop window on the FAQ page. Each view opened by a fresh page load.

| screen | queries on open | slowest query | settled (cold) | changed |
|---|---|---|---|---|
| Plan edit view (Starter Shuttle, en) | 3 plan (record, count, next/previous window) + 1 menu dots + 3 component lists (CTA, perks, additional perks: one `WHERE <parent column> = 1 ORDER BY position` each) + 2 session gets at hello and 2 at the page's reconnect | 6.3 ms (plan window) | 965 ms | nothing; within budget |
| Global edit view (en) | 1 global + 1 menu dots + 8 component lists (navbar, footer, SEO, then left / right navbar items and the footer's three link lists, each once) + session gets | 5.9 ms (a link list) | 848 ms | nothing; within budget |
| Idle, either view open (15-20 s) | only the 30 s session re-check (2 gets) | — | — | none |

No query repeated within an open; no query per row (a nested list is one query per list, not
per item). A save writes one record per changed component row (see FEEDBACK.md for the double
refresh per write that every save already has).

## What is left, and why

- **Each save re-reads every open collection of the table twice**: once after the API's own
  write and once more on the Postgres NOTIFY echo of the same write (`notify: true`). Visible as
  pairs of identical windows a few ms apart. Server behaviour, in `FEEDBACK.md`.
- **Session re-check every 30 s per socket** (2 gets): Vantage's session validity check, not a
  page poll; 0.07 queries/s per signed-in tab.
- **The list's window survives into the edit view** when opened from the list (the same
  collection object; the client keeps it subscribed), so a save also refreshes it. Harmless
  (one 10-row window) and it makes Back instant.
- Cold settle times include loading the 968 kB bundle and the WebSocket sign-in; both under 1 s.

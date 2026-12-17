# 14 Releases: questions

Strapi's Releases can't be opened (paid feature, no licence): the questions pointed at our
wireframes. All four wireframes approved 2026-12-17 (`mockups/*.approved.png`).

## Open

(none)

## Answered (2026-12-17, coordinator decisions on the recommendations; scope from the user)

- Scope (the user): **no background worker**. Scheduled releases are **postponed, not
  dropped**: no `release_due` workflow, no schedule picker or timezone in the build. The
  approved wireframes' schedule elements (release-form states 1, 3, 4; "Schedule" column and
  dates in releases-list; "Scheduled for", Overdue, missed-schedule wording and the early-publish
  confirmation in release-detail; dates in add-to-release) are **not built**.
- Q1 (authors): authors see, read-only, which releases their own entries are in (the edit
  view's Releases box); no Releases page, no changes. → rights.md
- Q2 (release mode): both modes; "Require every entry to be ready" is the default. → specced
- Q8 (size): at most 100 entries per release. → specced
- Q9 (licence limit): won't copy; no limit. → `won't`
- Q10 (why not ready): the first problem as a sentence in the row; "Open entry" shows the
  field error. → specced
- Q11 (create release from skipped): yes. → specced
- Q12 (ours): "New release" inside the Add to release dialog, adding the entry once created.
  → specced
- Q14 (releases list): Planned / Done tabs. → specced
- Q3 (missed schedule), for when scheduling returns: **publish late and mark it late** (not
  Strapi's fail after 5 minutes). → scheduling.md (postponed)
- Q4, Q5, Q6, Q7, Q13, Q15: moot while scheduling is postponed; asked again with it.

## Postponed

- Scheduled releases (scheduling.md): Q4 (whose rights at run time), Q5 (scheduler account),
  Q6 (default timezone), Q7 (worker in production), Q13 (precision), Q15 (confirm early
  publish) come back when the user brings the worker into scope.

## For the coordinator (not for the user)

- The refactor of `publish_entries` / `unpublish_entries` writes into `lib/content.rhai`
  (`publish_draft`, `unpublish_version`) touches 06/07: their scenarios must stay green.
- The `publishing` exceptions (7 tables + `datasource/contrapi.yaml`) gain `release_publish`.
- When scheduling returns: verify `now()` in a workflow `where` first (scheduling.md), and
  how `run_as` fills `session.roles`.

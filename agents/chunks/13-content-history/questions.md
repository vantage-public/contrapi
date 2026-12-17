# 13 Content history: questions

Strapi can't show its History screen without a licence, so the questions were asked on our
wireframe `mockups/history.html` beside the web edit view of the plan Starter in English.

## Open

(none)

## Answered

- Q1 (History page, 2026-12-17): `mockups/history.html`, states 0-7. Approved as drawn
  (`mockups/history.approved.png`). The empty state's line "the first one appears a few seconds
  after a save" is dropped with the background worker (Q5). → specced
- Q2 (Baseline for existing entries, 2026-12-17): yes, every existing entry gets a first version
  when history is switched on (`record_history_baseline`, a desktop action run once). → specced
- Q3 (What a version card says, 2026-12-17): what happened only (Saved, Published, Restored
  from …, with the changed fields); not Strapi's source. → specced
- Q4 (Deleted entries, 2026-12-17): deleted entries and languages are not restorable; their
  versions show on the desktop until they expire. → postponed (feature row kept)
- Q5 (Production workers, 2026-12-17): **no background worker**. The `record_history` and
  `expire_history` workflows and the `history_due` query table are dropped. Publish, unpublish,
  discard, restore and the creating actions write their version in their own transaction; a web
  Save is followed by the web calling `snapshot_version` (idempotent; saves by the same person
  within 10 s of the previous version merge into it), best effort; desktop edits are versioned
  only at their next publish, restore or web save. Retention: an entry's expired versions are
  deleted whenever it gets a new version, and by the desktop action **Purge expired history**;
  never the newest. → specced (snapshots.md, retention.md)
- Q6 (Retention, 2026-12-17): 90 days; a later change of the setting applies to new versions
  only. → specced
- Q7 (Quick saves, 2026-12-17): yes, saves within 10 s merge into one version. → specced

## Postponed

- Q4: restoring a deleted entry or language (would re-create it as a draft). Ask again if users
  miss it.

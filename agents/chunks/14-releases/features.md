# 14 Releases: features

Specced 2026-12-17 from `refs/strapi/packages/core/content-releases` (v5.66.0, 14,723 lines
without tests and translations). Paid Strapi feature, no licence: nothing studied in the
running UI; the reference Postgres has the three (empty, 5.58-shaped) tables only. Specs in
`notes/`, wireframes in `mockups/` (all four approved 2026-12-17; their schedule elements are not built), scenarios in
`tests/scenarios/releases.yaml` with `tests/fixtures/releases.json` (the scheduled ones stay parked in
`scenarios/releases-scheduled.yaml`).

Scope 2026-12-17 (the user): no background worker, so scheduled releases are postponed; every
release is published by hand.

Built 2026-12-17 (implementer): tables `release`, `release_action`, query table `entry_release`;
`lib/release.rhai`; `lib/content.rhai` `publish_draft` / `unpublish_version` (now used by
publish_entries, unpublish_entries and release_publish) and `ready_problem`; actions
`save_release`, `delete_release`, `add_to_release`, `remove_from_release`,
`set_release_action_type`, `check_release`, `release_readiness`, `release_rights`,
`release_publish`, `release_from_skipped`; `delete_entries` / `delete_locale` remove planned
release entries; API entities `releases`, `release_actions`, `entry_releases`; desktop pages
`releases`, `release_actions`; web `/plugins/content-releases` (list, release page), Add to release
(edit view menu, list bulk bar), the edit view's Releases box, the list's "To be released in", a
`/gallery` section. Access tests `tests/access/release.yaml`, `release_action.yaml`,
`entry_release.yaml`; the probe's releases section.

Paths: `srv` = `server/src`, `adm` = `admin/src`.

| feature | frontend | backend | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| Release: name, release mode; unique name among planned | `adm/components/ReleaseDrawer.tsx` | `srv/services/release.ts` create/update, `services/validation.ts` | `strapi_releases` → `release` | built | releases.yaml#release-rules | model.md, screens.md §2 (schedule fields not built) |
| Schedule on a release: date, time, IANA timezone, in the future | drawer "Schedule" | `validateScheduledAtIsLaterThanNow` | `scheduled_at`, `timezone` | postponed | releases-scheduled.yaml (postponed) | user: no background worker (2026-12-17); scheduling.md |
| Frozen once run: no edit, no delete, no entry changes (desktop passes) | detail header menu | `utils/transactions.ts` `lockPlannedRelease` | `released_at` | built | releases.yaml#release-rules | model.md |
| Release entries: publish / unpublish per document × locale; single types resolved; an entry in several releases, once per release | | `services/release-action.ts` `prepareAction` | `strapi_release_actions` → `release_action` | built | releases.yaml#add-entries | model.md, entries.md |
| Add to release from the edit view | `adm/components/ReleaseActionModal.tsx` | `release-action.ts` `create` | | built | releases.yaml#add-entries | entries.md, mockups/add-to-release.approved.png; Q12 "New release" in the dialog; in the edit view's ⋯ menu, as the approved mockup shows |
| Add to release from the list (bulk), duplicates counted | list bulk bar | `release-action.ts` `createMany` | | built | releases.yaml#add-entries | entries.md |
| Remove an entry; switch Publish ↔ Unpublish | detail table, edit view panel | `release-action.ts` `delete`, `update` | | built | releases.yaml#remove-and-switch | entries.md |
| Readiness per entry and release (empty / ready / blocked), live; unpublish always ready | detail status column, list "x of y ready" | `utils/publishability.ts`, `release.ts` `updateReleaseStatus` | `is_entry_valid` (not copied: read-time) | built | releases.yaml#release-now-blocked | model.md (`check_release`, `release_readiness`); rich text / JSON not re-parsed for readiness (the hooks check them on every save and on the publish write; NOTES.md) |
| Entry edited or draft discarded: nothing to update (read-time readiness) | | `middlewares/documents.ts` revalidate | | built | releases.yaml#entry-edited | entries.md; Strapi's revalidation not copied |
| Entry deleted (all languages or one): its planned entries leave the release; frozen releases keep the record | "Deleted entry" | `middlewares/documents.ts` delete, `bootstrap.ts` afterDeleteMany | | built | releases.yaml#entry-deleted, #entry-deleted-one-language, #entry-deleted-on-desktop | entries.md; in `delete_entries` / `delete_locale` |
| Release now, all or nothing: one transaction, the failure recorded with the entry's reason | detail "Publish" | `services/release-run.ts` `runLocked`, `releaseAllEntries` | outcomes, totals | built | releases.yaml#release-now, #release-now-run-fails, #release-held-by-stage | release-run.md (`release_publish`); chunk 12's required stage and chunk 13's history versions apply |
| Blocked release refused with the entry's reason, nothing written | detail "Publish" disabled + reason | `release-run.ts` manual branch | | built | releases.yaml#release-now-blocked | release-run.md |
| Release mode "Release all ready entries" (allow partial): done / partial / failed | drawer radio, list column | `releaseEachEntry` | `release_condition` → `release_mode` | built | releases.yaml#release-partial | release-run.md; Q2 |
| Run order: by type, publishes before unpublishes; relation dependency order with 03 | | `utils/publish-order.ts` | | partly | | release-run.md; type and action order built (`release::run_order`); relation order waits for 03 (paused) |
| One run at a time per release (lock) | | `lockRelease` | | built | releases.yaml#release-twice | release-run.md (`epoch`; allow-partial claims the run by stamping `released_at`) |
| Scheduled release fires at its time | drawer schedule | `services/scheduling.ts` `set`, cron | `scheduled_at`, `timezone` | postponed | releases-scheduled.yaml (postponed) | user: no background worker (2026-12-17); scheduling.md |
| Scheduled release blocked at its time: freezes failed | | `release-run.ts` scheduled branch | | postponed | releases-scheduled.yaml (postponed) | scheduling.md |
| Missed schedule (worker down > 5 min): failed, "Server unavailable"; empty → done | detail outcome | `scheduling.ts` sweep, `release.ts` `recordMissedRun` | `failure_reason` | postponed | releases-scheduled.yaml (postponed) | scheduling.md; Q3 answered for later: publish late and mark it late |
| Publish a scheduled release early by hand | detail "Publish" | `constants.ts` comment | | postponed | | scheduling.md (no schedules yet: every release is published by hand) |
| Who may manage, fill and run releases: the 09 publish rights; authors see their own entries' releases read-only (Q1) | buttons shown per `release_rights` | `constants.ts` `ACTIONS` (7 permissions) | | built | releases.yaml#author-cant-manage, #translator-cant-run-english, #translator-adds-french | rights.md; Q1 answered; table rules on `release` (id) and `release_action` (locale); access tests; scheduled-run rights postponed (Q4, Q5) |
| Releases list: Planned / Done tabs, sort, filters, entries "x of y ready", release mode, status chips | `adm/pages/ReleasesPage.tsx` | `release.ts` `findPage`, `countByStatus` | | built | | screens.md §1, mockups/releases-list.approved.png (Q14: tabs); no Schedule column |
| Release detail: group by type / locale / action; tabs All / Ready / Not ready (Released / Skipped); outcomes with reasons | `adm/pages/ReleaseDetailsPage.tsx` | `release-action.ts` `findPage`, `groupActions` | | built | | screens.md §3, mockups/release-detail.approved.png; schedule parts not built |
| Why an entry isn't ready / was skipped (reason) | `adm/components/EntryReasonDrawer.tsx` | `publishability.ts` reasons | `reason` | built | releases.yaml#release-now-blocked | screens.md §3; Q10: sentence in the row |
| Create release from skipped entries | `CreateReleaseFromSkippedDrawer.tsx` | `release.ts` `createFromSkippedEntries` | | built | releases.yaml#from-skipped | screens.md §3; Q11: yes (named "{name} - skipped entries"; rename with Edit) |
| Edit view panel "Will be published in" with Remove / Edit release | `adm/components/ReleasesPanel.tsx` | `controllers/release.ts` findByDocumentAttachedToRelease | | built | | screens.md §5 (`entry_release`); read-only for authors |
| List column "To be released in" | `adm/components/ReleaseListCell.tsx` | `mapEntriesToReleases` | | built | | screens.md §6 |
| Home "Upcoming releases" | `adm/components/Widgets.tsx` | | | postponed | | screens.md §7: only scheduled releases are "upcoming" |
| Default timezone setting | `adm/pages/ReleasesSettingsPage.tsx` | `services/settings.ts` | `strapi_core_store_settings` | postponed | | with scheduling (Q6) |
| Pending releases licence limit | "You have reached the {number} pending releases limit." | `validation.ts` `validatePendingReleasesLimit` | | won't | | Q9: no licence limit (decided 2026-12-17) |
| Audit events (create, update, delete, trigger, entry add/update/remove) | | `srv/audit-logs.ts` | | built | | Vantage `log_events` / `log_changes`; nothing to build |
| `releases.publish` webhook | | `release.ts` `dispatchWebhook` | | not yet | | webhooks are "Around the request" (chunks.md) |
| Desktop admin page over releases with "Publish now" | | | | built | | screens.md "Desktop"; `page/releases.yaml` (+ "Create release from skipped"), `page/release_actions.yaml` |

Around the request (for `chunks.md`): the `releases.publish` webhook (with Webhooks), Strapi's
telemetry events, the "Purchase Releases" upsell page (`PurchaseContentReleases.tsx`), the
`unstable_addGroupBy` plugin hook.

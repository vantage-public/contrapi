# 13 Content history: features

Specced 2026-12-17 from `refs/strapi` (v5.66.0) only: content history is Strapi's paid
`cms-content-history` (Growth); the user has no licence, so the reference Strapi can't show it
and no row was written there. Server: `packages/core/content-manager/server/src/history`
(models, `services/lifecycles.ts`, `history.ts`, `utils.ts`, controllers; ~1,100 lines);
admin: `admin/src/history` (History page, version list, preview, header; ~2,100 lines).
Specs: `notes/`. Scenario: `tests/scenarios/content-history.yaml` (moved from `scenarios/`
when built; two setup steps added where the fixture couldn't reach the state, and three
restore-rights scenarios added after the security review). Wireframe approved:
`mockups/history.approved.png`. Revised the same day after the user's answers (questions.md): no
background worker.

Built 2026-12-17 (implementer): `table/history_version.yaml`, `tests/schema.sql`, the editorial
rule (`datasource/contrapi.yaml`: owned list; deleting versions counts as writing; a
`restore_version` exception for translators with languages, the body the boundary),
`lib/content.rhai` (snapshot, items, restore, retention helpers; `json_of`), actions
`snapshot_version`, `restore_version`, `version_preview`, `record_history_baseline`,
`purge_expired_history` (+ the creating, publishing and delete actions), `application.yaml`
`history_retention_days`, `api/admin.yaml` (`history_versions`), desktop `page/history.yaml`,
History row action and "Open entry" narrowing on the 12 content pages, web
`pages/HistoryPage.tsx`, `components/history.tsx`, `history.ts`, the edit view's menu entry and
snapshot after Save (also side by side and create), `/gallery` section, access test
`tests/access/history_version.yaml`, probe section. Baseline: run once after each seed load
(ingress.sh prints how). Screenshots: `shots/`.

Design in one line: a `history_version` snapshot table (not `log_changes:`; storage.md
compares them), written by actions only: inside publish / unpublish / discard / restore /
create, and by `snapshot_version`, which the web calls after each Save (idempotent, merging a
person's saves within 10 s); restore is one atomic action under the editorial rule; versions
expire 90 days after they stop being current, purged on the entry's next version or from the
desktop, never the newest.

| feature | frontend | backend | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| A version per entry × locale: the draft row with its whole component and block tree, status after the event | | `services/lifecycles.ts` middleware, `models/history-version.ts` | `strapi_history_versions` → `history_version` | built | content-history.yaml#history | storage.md (decision: snapshot table, not `log_changes:`) |
| Version after a web Save: the edit view calls `snapshot_version` (idempotent, best effort) | edit view Save | `lifecycles.ts` (`update`) | | built | #history, #snapshot-is-idempotent, #snapshot-of-a-deleted-entry | snapshots.md (Q5) |
| A person's saves within 10 s merge into one version (never another person's, never a publish or restore) | | | | built | #quick-saves-coalesce, #others-save-not-coalesced | snapshots.md (Q7) |
| Version on create, clone, new translation, fill | | `lifecycles.ts` (`create`, `clone`) | | built | #create-writes-a-version | snapshots.md; changes `create_entry`, `clone_entry`, `create_translation`, `save_filled_translation` |
| Version on publish (one per document × locale, bulk and several locales), unpublish, discard, inside their transactions | | `lifecycles.ts` (`publish`, `unpublish`, `discardDraft`; the publish's draft update silenced by URL) | | built | #history, #nothing-new-after-publish, #discard-writes-a-version, #bulk-publish-one-per-pair | snapshots.md; changes `publish_entries`, `unpublish_entries`, `discard_draft` |
| Desktop, MCP and script edits: no version of their own; versioned at the next publish, restore or web save | | (Strapi records Content API writes) | | built | | snapshots.md (Q5: the user's choice) |
| Who made each version: the session | Versions card "by …" | `authors.ts`, `services/authors.ts` | `author_id`, `author_name` | built | #history | storage.md |
| What happened and which fields changed, per version (ours; no source) | Versions card | | `event`, `changed_fields` | built | #history | history-page.md (Q3) |
| A baseline version for entries that existed before history (desktop "Record first versions", once) | | | | built | #baseline | snapshots.md (Q2) |
| History page: version list (newest first, current marked, status, author, time), read-only preview in the edit layout, locale switch, live new versions | `…/:id/history?version=` | `controllers/history-version.ts` `findMany`, `services/history.ts` `findVersionsPage` | | built | | history-page.md, mockups/history.approved.png (Q1) |
| Preview answer: fields by path, Changed (ours), New field, Unknown fields, missing relations / assets counts | preview | `VersionContent.tsx`, `getSchemaAttributesDiff` | | built | #preview | history-page.md (`version_preview`) |
| Content History entry in the edit view's header menu, disabled for unsaved entries and locales | edit view ⋯ | `HistoryAction.tsx` | | built | | history-page.md |
| Restore: draft fields and whole tree from the version, atomic; published row untouched (→ Modified); records a "restored" version | Restore + confirm | `restoreVersion` | | built | #restore, #restore-is-atomic, #restore-unknown-version | restore.md |
| Restore skips fields removed since and sets fields added since to empty | | `restoreVersion` schema diff | | built | #restore-skips-unknown-fields | restore.md |
| Restore refused on the current version | Restore disabled | `VersionHeader.tsx` | | built | #restore-current-refused | restore.md |
| Who may restore: whoever may save that entry × locale (09); reviewers never; others' entries refused | Restore disabled with a hint | `permissionChecker.cannot.update()` (type-level only: anti-pattern) | | built | #restore-refused-for-reviewer, #restore-refused-for-translator-outside-language, #restore-refused-for-other-author | restore.md |
| Who reads versions: as the entries (editorial rule; pure authors their own entries') | 403 state | `findMany` read check (type-level only: anti-pattern) | `history_version.created_by_id`, `locale` | built | access: history_version.yaml (to capture) | storage.md, history-page.md |
| Versions are immutable (only the expiry date changes) | | | | built | #version-is-immutable | storage.md hooks |
| Retention: 90 days after a version stops being current (setting, applies to new versions); purged when the entry gets a new version; the newest never | | `deleteHistoryDaily` cron, `DEFAULT_RETENTION_DAYS` | `expires_at` | built | #retention-on-write | retention.md (Q6) |
| Desktop "Purge expired history"; a deleted entry's versions expire and go with it | | | | built | #purge-keeps-the-newest, #deleted-entry-versions-expire | retention.md |
| Relations and media in versions, missing ones left out on restore | preview counts | `getRelationRestoreValue`, `getMediaRestoreValue` | | postponed (waits for 03, 08) | | restore.md |
| Desktop: history page over every version (filters, Restore, Open entry, Delete, Purge, Record first versions), History row action on the 12 content pages | | | | built | | desktop.md |
| Restore a deleted entry or locale | | (not reachable in Strapi) | | postponed | | restore.md (Q4) |
| History for Content API writes switchable off (`admin.history.contentApi.enabled`) | | `isContentApiHistoryEnabled` | | won't (proposed): the Strapi-shaped API is postponed (chunk 10) | | |
| "Premium feature" badge, licence entitlements | header badge | `entitlements.ts` | | won't (proposed): not a paid feature here | | |

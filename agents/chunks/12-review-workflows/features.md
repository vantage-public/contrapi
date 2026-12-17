# 12 Review workflows: features

Studied 2026-12-17 from `refs/strapi/packages/core/review-workflows` (v5.66.0: server, admin,
shared contracts; ~8,800 lines without tests) and the reference Postgres (read only:
`strapi_workflows*`). Strapi's review workflows are an Enterprise feature and the user has no
licence: no screen was opened; the wireframes in `mockups/` stand in for them (all four approved
by the user 2026-12-17, `mockups/*.approved.png`; every question answered, questions.md).
Specs: `notes/`. Scenarios: `tests/scenarios/review-workflows.yaml` (+ fixture
`tests/fixtures/review-workflows.json`), moved from `scenarios/` at build time. Seed: `seed/`,
loaded by `tests/make_seed.py` (`review` prints chunk 12's rows alone).

Built 2026-12-17 (branch `review-workflows`). Where it lives: `tests/schema.sql` (5 tables, the
view `entry_review_state`), `table/review_*.yaml`, `table/entry_review.yaml`, the six review
columns on the 12 content tables, `entry_queue` / `waiting_by_type`, `lib/content.rhai`
(review section), `action/move_stage`, `assign_entry`, `review_options`, `assignee_options`,
`delete_stage` (+ confirm, + the desktop's `move_stage_form` / `assign_entry_form`),
`publish_entries` / `check_publish`, `page/review_*.yaml` (menu "Review workflows"),
`web/admin/src/review.tsx`, `pages/ReviewQueue.tsx`, `Home.tsx`, `ListView.tsx`, `EditView.tsx`,
`pages/ReviewGallery.tsx`. Differences from the notes, all implementation details: the stage
roles' id is computed by the database like `admin_user_role`'s (no normalise); `admin_name` gained
`active` (actions can't read the identity table `admin_user`); `admin_user_role`'s own rule lets
`assignee_options` / `assign_entry` read roles; `entry_queue` also carries
`stage_changed_by_name` (the approved wireframes' "moved by"); the list's `assignee_id` reads `''`
for nobody (FEEDBACK.md: a client `where` can't match NULL); icons `ArrowRight` / `UserCheck`
(the notes' `ArrowRightLeft` / `UserRound` aren't in the bundled set).

What is ours vs Strapi's: the data model (one `entry_review` table instead of two join tables per
type), the language rule on moves, the assignee being able to open the entry, Publish disabled
before the required stage, the To publish page's In review tab, Home's "Assigned to you" first.

| feature | frontend | backend | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| Workflows: name (unique), several per project, desktop-only configuration | Settings › Review Workflows (`routes/settings/index.tsx`, `id.tsx`) | `services/workflows.ts`, `validation.ts` | `strapi_workflows` | built | stage-delete-refusals | workflows-and-stages.md; `review_workflow`, desktop binder |
| Stages: name (unique per workflow), colour, order; add, rename, reorder, delete | `components/Stages.tsx`, `ColorSwatches.tsx` | `services/stages.ts` | `strapi_workflows_stages`, `_workflow_lnk` | built | stage-delete-refusals | `review_stage`, hooks |
| Deleting a stage moves its entries to the previous stage | the save's confirm | `stages.ts` `replaceStages` | | built | stage-delete-moves-entries | `delete_stage` (desktop action); plain delete refused while used |
| One workflow per content type ("Associated to"); moving a type resets its entries to the new first stage | `WorkflowAttributes.tsx` | `workflow-content-types.ts` | `strapi_workflows.content_types` (JSON) | built | type-moved-to-another-workflow | `review_workflow_type` keyed by type; nothing rewritten |
| Default workflow "Default" with To do, Ready to review, In progress, Reviewed | | `bootstrap.ts` `initDefaultWorkflow` | 1 workflow, 4 stages | built (seed) | | seed/; order Q2, types Q3 |
| Stage per entry, per document × locale; first stage for new entries, clones, new locales | | `document-service-middleware.ts` `assignStageOnCreate` | `<table>_strapi_stage_lnk` | built | author-moves-own-entry, per-locale | entry-stage-and-assignee.md; `entry_review`, "no row = first stage" |
| Draft and published rows share the stage; publish, unpublish, discard keep it | | (publish copies relations) | | built | reviewer-reviews-and-publishes, no-reset-on-edit | Q1: no reset, like Strapi |
| Move an entry to a stage (`move_stage`), checked by role: who may move entries **to** a stage, who may move them **out of** one; Super Admin always | edit view `StageSelect.tsx` | `controllers/stages.ts` `updateEntity`, `services/stage-permissions.ts` | `strapi_workflows_stages_permissions_lnk` | built | author-moves-own-entry (+3 what-ifs), reviewer-*, translator-languages | stage-permissions.md; `review_stage_role`; roles seed Q4 |
| Stage moves respect the editorial rule (own entries for authors) and languages (ours; Strapi checks neither) | | | | built | author-cant-move-others-entry, translator-languages | Q5 |
| The stages a person may move to now (`review_options`), with the reason when none | edit view | `listAvailableStages` | | built | author-cant-move-back-from-ready | |
| Assignee per document × locale; change needs "may move out of the current stage"; clear | `AssigneeSelect.tsx` | `controllers/assignees.ts`, `services/assignees.ts` | `<table>_strapi_assignee_lnk` | built | assign, author-cant-assign-in-ready | `assign_entry` |
| Assignee must be active and able to open the entry (ours) | | ("TODO" in Strapi) | | built | assign | Q6 |
| Assignee picker: search people who may open the entry | `AssigneeSelect.tsx` (search, load more) | admin users API | | built | assign | `assignee_options` |
| Required stage for publishing, enforced in `publish_entries`, before the field rules | settings: "Required stage for publishing" | `checkStageBeforePublish` | `strapi_workflows_stage_required_to_publish_lnk` | built | reviewer-reviews-and-publishes, per-locale, check-publish-names-stage | required-stage-to-publish.md |
| Publish disabled with the reason before the required stage (ours; Strapi refuses after the click) | edit view, 07's multi-locale dialog, bulk dialog | | | built | | required-stage-to-publish.md |
| Types without a workflow unchanged | | | | built | type-without-workflow | |
| Edit view panel "Review Workflows": Review stage, Assignee, hints, toasts; hidden on the Published tab | `Panel.tsx`, `Header.tsx` (compact) | | | built | | mockups/edit-view-review-panel.html |
| List columns Review stage and Assignee, sortable (by stage order: ours) | `constants.tsx`, `TableColumns.tsx` | | | built | | lists-home-queue.md; mockups/list-review-columns.html; 6 `expr:` columns per content table over the view `entry_review_state` |
| List filters Review stage (is, is not) and Assignee (is, is not, is empty, is not empty); "Assigned to me" chip (ours) | `StageFilter.tsx`, `AssigneeFilter.tsx` | | | built | | same |
| To publish: Ready to publish (required stage) and In review tabs (ours) | | | | built | | mockups/to-publish-stages.html; Q7 |
| Home: Assigned to you; stage badges; Waiting to be published honours the required stage | `components/Widgets.tsx` "Assigned to me" | `homepage/services/homepage.ts` | | built | | mockups/home-assigned.html |
| Menu dots count only entries ready to publish for publishers | | | | built | | lists-home-queue.md |
| Stage and assignee left out of fill-from-locale | | i18n `fill-from-locale.ts` | | built | | nothing to do: they aren't columns of the entry |
| Deleting entries or a locale removes their stage rows | | (join rows cascade) | | built | delete-takes-review-rows | |
| Stage history: who moved what when, configuration changes | Settings › Audit Logs (Enterprise) | `audit-logs.ts` | | built | | history-webhook-notifications.md; `review_log` (desktop) |
| Stage-change webhook `review-workflows.updateEntryStage` | Settings › Webhooks | `handleStageOnUpdate` | | won't | | the user, Q8 (2026-12-17): out, with Webhooks on "Around the request" |
| Notifications to the assignee | (none in Strapi) | | | won't | | the user, Q8: out; no background worker in 12 |
| Licence limits (workflows, stages per workflow), limit modals, purchase page | `LimitsModal.tsx`, `purchase-review-workflows.tsx` | `entitlements.ts` | | won't (not applicable) | | no licence tiers here |
| Telemetry (weekly metrics) | | `services/metrics` | | won't (not applicable) | | |
| Workflow settings permissions (create, read, update, delete workflows) per admin role | Roles › Settings | `config/actions.ts` | | won't (desktop only) | | the desktop admin configures; decision in agents/README.md |
| Stage and assignee in the preview header (compact) | `Header.tsx` | | | postponed | | waits for 11 (preview) |
| Releases check the required stage | content-releases | `publishability.ts` | | postponed | | chunk 14, through `publish_entries`'s lib checks |

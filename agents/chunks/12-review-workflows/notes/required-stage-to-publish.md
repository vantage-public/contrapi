# "Required stage for publishing", enforced in `publish_entries`

## What Vantage already does

- `publish_entries`, `check_publish` and the bulk dialogs exist (06, 07): all-or-nothing, every
  pair checked before anything is written, problems named per entry and locale. This chunk adds
  one check to the same loop; no new action.
- `fail()` reaches the web whole; the bulk dialog's validation table already shows a problem per
  row.

## What Strapi does

- `review_workflow.stageRequiredToPublish` (optional). `document-service-middleware.ts`
  `checkStageBeforePublish`: on every `publish` through the document service (admin, bulk,
  releases, API), if the type's workflow has a required stage and the draft's stage (that locale)
  isn't it → `ValidationError('Entry is not at the required stage to publish')`. Checked
  **before** the field validation.
- The edit view's Publish button stays enabled; the click fails with the error toast. Releases
  check it too (`content-releases/server/src/utils/publishability.ts`: "stage" reason in the
  release's entry drawer): chunk 14.
- Unpublish, discard: no stage check.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| Publish is offered, then refused | Publish is disabled with the reason in its tooltip; the server refuses regardless |
| "Entry is not at the required stage to publish" for one or a hundred entries | names the stage, and the entry and locale in bulk |
| The To publish (our 09 queue) would list entries nobody may publish yet | "Ready to publish" lists only what passes; the rest is "In review" (`lists-home-queue.md`) |

## Our design

### `lib/content.rhai`

`stage_problem(h, t, draft)`: `()` when `review_state(…).ready_to_publish`, else
`Not in "Reviewed" yet` (the required stage's name). Used by both actions.

### `publish_entries` (06 step 4, per pair, before `publish_problem`)

Not on the desktop (`session.is_desktop()`: the desktop admin is never restricted; a state lock):

- one document, one locale: `fail("This entry must be in the \"Reviewed\" stage before it is published")`;
- otherwise 06/07's `pair_problem` format with the stage problem: `Launch: not in "Reviewed" yet`,
  `French (fr): not in "Reviewed" yet`, `Launch (French (fr)): not in "Reviewed" yet`.

The stage check comes before the field rules (Strapi's order): a draft that isn't reviewed is
refused for that, whatever its fields say. Nothing is written when any pair fails (06).

### `check_publish`

Each item's `problem` is the stage problem (capitalised: `Not in "Reviewed" yet`) when there is
one, else the field problem as today. New item field `stage_name` (the current stage, `()` without
a workflow). The desktop's check reports no stage problem (it may publish).

### The web

- Edit view (06's Publish, 07's Publish Multiple Locales): Publish disabled while
  `review_options.ready_to_publish` is false, tooltip `Move this entry to "Reviewed" to publish it`;
  the Entry panel shows a line `Publishing needs the "Reviewed" stage` under the buttons. Re-read
  after a move.
- 07's Publish Multiple Locales table: the Publication Status column shows the stage problem for
  that locale (from `check_publish`), the row isn't tickable.
- List bulk publish (06's dialog): rows not at the required stage show the problem and aren't
  published (all-or-nothing as now: the user unticks them).
- Unpublish, discard: unchanged.

### Chunk 14 (releases)

A release's publish goes through `publish_entries`'s checks (lib), so it inherits this rule; its
"why can't this entry be published" drawer reads `check_publish`. Noted for 14's analyst.

## How it is checked

Scenarios `reviewer-reviews-and-publishes` (refused at Ready to review, published at Reviewed,
stage kept after publishing), `per-locale` (two locales, one not reviewed: refused naming French,
nothing published), `check-publish-names-stage`, `desktop-not-restricted`, `type-without-workflow`
(Plan publishes with no stage at all).

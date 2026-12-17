# Stage history, the stage-change webhook, notifications

## What Vantage already does

- The audit trail: `log_changes:` on a table writes every new, edit and delete into a log table
  with who, when, and the changed fields before and after, whatever surface wrote it; a table's
  own `log_changes: { into: … }` turns it on for that table alone
  (`vantage-queries/references/audit-trail.md`). Not live; read on the desktop.
- Work after a save (a webhook call, an email) is a workflow: an action per record entering a
  set, the action's write takes it out (the ack), at least once, `start: manual` for anything
  leaving the app (`vantage-actions/references/workflows.md`).

## What Strapi does

- Audit logs (Enterprise, `server/src/audit-logs.ts`): `workflow.create`, `workflow.update`
  (with a diff of name, content types, stages with their from/to roles, required stage),
  `workflow.delete`, `entry.assignee.update` (before/after ids) and the stage change
  `review-workflows.updateEntryStage`. Shown in Settings › Audit Logs.
- Webhook event `review-workflows.updateEntryStage` (`constants/webhook-events.ts`,
  `document-service-middleware.ts` `handleStageOnUpdate`): payload `model`, `uid`,
  `entity: { id, documentId, locale, status: 'draft' }`, `workflow: { id, stages: { from: {id,
  name}, to: {id, name} } }`. Sent only when the stage really changed. Webhooks are configured in
  Settings › Webhooks.
- No notification to the assignee (no email, no bell). The Home widget "Assigned to me" is the
  only signal. Metrics (`services/metrics`) send telemetry; not rebuilt.

## Our design

### Stage history: `review_log` (desktop)

`log_changes: { into: review_log }` on `entry_review`, `review_workflow`, `review_stage`,
`review_stage_role`, `review_workflow_type`. `review_log` (`contrapi`, conventional columns `id,
at, who, action, table, record, before, after, group`, plus `summary` set by a table-level log
script on `entry_review`: `Moved Articles "Orbit" (en) from "To do" to "In progress"` /
`Assigned … to Rita Reviewer`). Read-only, not served. Desktop page `page/review_history.yaml`: a
grid over `review_log`, newest first, filter by table and record.

On the web the edit view shows only the last move ("In Ready to review since 2 days · moved by
Arthur Author", from `entry_review.stage_changed_*`); a full history there is chunk 13's
(content history), which may show `review_log` entries beside versions (Q9).

If chunk 13 turns on a project-wide `log_changes`, these table-level blocks go and the default
log takes them.

Q8, Q9 (the user, 2026-12-17): webhook and notifications out; the desktop history page is
enough. Nothing in chunk 12 runs a Vantage workflow or any background worker: every write is
an action the person runs (`move_stage`, `assign_entry`, `delete_stage`) and the log is written
by `log_changes` within the save. The sketch below is for the record only.

### The stage-change webhook: not built (Around the request)

Webhooks are on the "Around the request" list (chunks.md). If the user picks webhooks later, the
stage event is one workflow and no new table:

```yaml
# workflow/stage_webhook.yaml (sketch, not built)
source: entry_review
where: 'table.where("stage_id", "is_not", ...)'   # stage_id differs from notified_stage_id
action: send_stage_webhook        # POSTs Strapi's payload with Idempotency-Key = id + stage_changed_at,
                                  # then sets notified_stage_id = stage_id (the ack)
start: manual
```

(needs a `notified_stage_id` column; two quick moves send only the last, unlike Strapi's one per
move. A `stage_event` outbox table written by `move_stage` would keep every move.)

### Notifications: none (out of scope)

Strapi has none. Ours: Home's "Assigned to you" and the In review tab are live, which is more
than Strapi. An email to the new assignee would be the same workflow shape as above
(`assignee_id` differs from `notified_assignee_id`), but the project sends no email (the Email
plugin is "Around the request"); with an email provider it is one workflow and one action.

## Anti-patterns

- Strapi's audit of stage changes exists only with the Enterprise audit-log licence; ours is the
  Vantage log, always on for these tables.
- The webhook payload's `entity.status: 'draft'` is hard-coded; a sketch above would send the
  document × locale only.

## How it is checked

`run_data_script` after a move: one `review_log` row with before/after `stage_id` and the summary;
`ui_navigate` to `review_history`. No scenario (the log isn't written in scenario tests:
`vantage-verification`).

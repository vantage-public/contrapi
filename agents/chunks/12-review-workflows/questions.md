# 12 Review workflows: questions

No Strapi screen can show these (Enterprise, no licence): they were asked with the wireframes
and `seed/` open.

## Open

(none)

## For the implementer (Vantage, to verify when building)

- V1: `UNIQUE (type, document_id, locale) NULLS NOT DISTINCT` needs Postgres 15+; check the
  composer and CI images, else rely on the text id alone.
- V2: `review_options.allowed_stage_ids` and `assignee_options.people` as `returns:` of type
  `array`, and `check_publish`'s new `stage_name` item field: confirm the generated web types.
- V3: the editorial rule's `owned` list gains `entry_review`; its two new exceptions
  (`move_stage`, `assign_entry` for reviewers) go beside `publish_entries`'.
- V4: performance of the six `expr:` columns per list row (lists-home-queue.md); measure in Phase 7.

## Answered

From the user, 2026-12-17:
- Q1 (stage reset): **no reset**, like Strapi: a content save, publish, unpublish or discard
  leaves the stage as it is. → entry-stage-and-assignee.md; scenario `no-reset-on-edit`.
- Q2 (stage order): **To do → In progress → Ready to review → Reviewed** (not Strapi's stored
  order), Strapi's colours by name. → seed/review_stage.json.
- Q3 (types): **Article and Page** use the Default workflow, **Reviewed required to publish**;
  the other ten types have none. → seed/review_workflow_type.json, review_workflow.json.
- Q4 (who moves what): the proposed role × stage table, accepted. → stage-permissions.md,
  seed/review_stage_role.json.
- Q5 (languages): stage moves follow the same language limits as publishing. → stage-permissions.md;
  scenario `translator-languages`.
- Q6 (assignee): must be active and able to open the entry. → entry-stage-and-assignee.md;
  scenario `assign`.
- Q7 (To publish): "Ready to publish" / "In review" tabs; the page is called "Review" for people
  who can't publish; no menu dot for entries in review. → lists-home-queue.md.
- Q8 (webhook, notifications): both out (webhooks stay on "Around the request"). Nothing in 12
  uses a Vantage workflow or background worker (the user removed the worker from scope for 13/14;
  12 never needed one). → history-webhook-notifications.md.
- Q9 (history): the desktop `review_history` page is enough; the edit view shows the last move only.
- Q13 (wireframes): all four approved: `mockups/edit-view-review-panel.approved.png`,
  `list-review-columns.approved.png`, `to-publish-stages.approved.png`, `home-assigned.approved.png`.

## Postponed

(none)

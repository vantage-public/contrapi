# 02 Edit view: questions

## Open

- Q1 (Strapi's screens, all features): http://localhost:1337/admin/auth/register-admin
  The reference Strapi's database was reset and asks to register the first admin, so no edit
  view was opened; the spec comes from the code and the stored layouts. Once someone is signed
  in, the screens to look at together (and to check the spec against) are:
  - a published article, English: http://localhost:1337/admin/content-manager/collection-types/api::article.article/oqtq05m9iz4bryv5ryjf5wz2?plugins[i18n][locale]=en
    (header, ⋯ menu with Information, Entry panel, Blocks editor, slug with Regenerate);
  - create an article: http://localhost:1337/admin/content-manager/collection-types/api::article.article/create?plugins[i18n][locale]=en
    (empty form, slug availability, Save creates a draft);
  - create a page: http://localhost:1337/admin/content-manager/collection-types/api::page.page/create?plugins[i18n][locale]=en
    (required slug filled with `slug` on open);
  - a plan (number and toggle): http://localhost:1337/admin/content-manager/collection-types/api::plan.plan?plugins[i18n][locale]=en, open "Starter" or any;
  - a single type: http://localhost:1337/admin/content-manager/single-types/api::global.global?plugins[i18n][locale]=en;
  - Duplicate on an article row: http://localhost:1337/admin/content-manager/collection-types/api::article.article?plugins[i18n][locale]=en, ⋯ → Duplicate (the "can't be duplicated directly" dialog).
  The analyst would then also save one test entry there to read `created_by_id` /
  `updated_by_id` and `updated_at` before and after (listed under Test records).
  Waiting until someone registers in Strapi.

## Answered

- Q7 (Save with defaults only, decided by the coordinator 2026-12-16): a new entry is saveable
  as soon as it is valid; creating is a change by itself.
- Q8 (Duplicate of a copy, decided by the coordinator 2026-12-16): strip a trailing `-<n>` and
  take the next free number (`x-1` → `x-2`), not `x-1-1`.
- Q2 (Slug follows the title, 2026-12-16): on a new entry the slug follows the title until the
  user edits the slug or the entry is first saved; Regenerate stays. → uid-slug.md
- Q3 (Two people editing one entry, 2026-12-16): "Save only my changed fields — use Vantage's
  servo/flash tech." The web form edits the record's client draft (`useServo`) and saves with
  `$flash()` (dirty fields only); different fields both survive, the same field: the later save
  wins. Save is never refused for being stale; the live banner stays and marks a clashing field.
  No `save_entry` action; entities allow `update` on the draft row only. → save-and-create.md,
  keyboard-and-live.md, scenario `save-stale-copy`
- Q4 (Next / previous keys, decided by the coordinator 2026-12-16): ⌘/Ctrl+Alt+↓/↑ everywhere,
  J/K when focus is outside a field, "‹ 3 of 11 ›" by the title; ⌘/Ctrl+S save.
  → keyboard-and-live.md
- Q5 (Duplicate, 2026-12-16): straight to the form: one click makes a new draft with a free slug
  (`orbit-1`) and opens it; no dialog. → duplicate.md
- Q6 (Who changed it, and when, 2026-12-16): the Information box is always visible in the right
  column (created/updated/published by and when, document id); ⋯ keeps the actions.
  → edit-form.md

## Postponed

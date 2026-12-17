# Bulk publish and unpublish from the list, with the validation table

Ticking entries in a draft & publish type's list and publishing or unpublishing them together.
The actions are `publish.md`'s and `unpublish-discard.md`'s, called with several ids. Scenario:
`tests/scenarios/draft-publish.yaml` `bulk`.

## What Vantage already does

- Several ids in one atomic action, as 01's bulk delete (`delete_entries`). Nothing new in the
  pattern.
- The rules are the hooks' (`lib/content.rhai`); a read-only script action can run the same
  functions without writing.
- The list's selection bar exists (01: "N entries selected", Delete); 06 adds two buttons.

## What the user sees in Strapi

- Selection bar on a D&P type: **Publish** (when any selected entry isn't Published and the user
  may publish), **Unpublish**, **Delete**.
- Publish opens a modal "Publish entries": a 2×2 summary (**Ready to publish** n, **Already
  published** n, **Ready to publish changes** n (Modified), **Waiting for action** n (errors)),
  then a table of the selected entries with a checkbox each, documentId, the main field, the
  status badge, and "Publication status": a red cross with the validation messages ("title: This
  value is required."), "Already Published", "Ready to publish changes" or "Ready to publish";
  a pencil opens the entry in a new tab. Buttons Cancel, **Refresh** (re-validates after fixing
  an entry in the other tab), **Publish** (disabled when nothing selectable). A confirm "Are you
  sure you want to publish these entries?" follows; while it runs each row reads "Publishing…".
  Afterwards the list keeps the entries that weren't published selected.
- Unpublish: a confirm, then the published ones are unpublished.

## What the original's code does

- `admin/src/pages/ListView/components/BulkActions/PublishAction.tsx`: fetches the drafts
  (`bulkFindForValidation`), validates each **in the browser** with the yup schema as published
  (`createYupSchema(..., { status: 'published' })`), sends only the selected ids without errors
  (`entriesToPublish`), already-published ones included.
- `collection-types.ts:bulkPublish` → `document-manager.ts:publishMany`: one transaction over all
  ids; any failure (a server-side validation error, a forbidden entry) fails the whole call.
- `bulkUnpublish` → `unpublishMany`: one transaction; documents without a published row are
  simply not found.

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| The table's validation is a second copy of the rules, in the browser, and can disagree with the server (the comments in `PublishAction.tsx` already patch one such case) | `check_publish` runs the server's own rule functions (`content::publish_problem`) without writing |
| Already-published entries are sent and re-published (new rows, new ids) | The web sends only Draft and Modified entries without a problem; publishing an unchanged entry would be harmless anyway (same id, same values) |
| Messages like "title: This value is required." (field key, not label) | The hook's words: "Description is required" |

## Our design

### `action/check_publish.yaml` (new; `kind: script`, not atomic, writes nothing; label "Check before publishing")

- params: `type`, `document_ids` (array, at most 100), `locale`; returns
  `entries` (array) of `#{ document_id, title, problem }` in the order given: `title` =
  `content::entry_label`, `problem` = `content::publish_problem(h, type, draft)` or `()`; a
  document with no draft in the locale gives `problem: "This entry no longer exists"`.
- Anyone who may read the list may call it (it reads only).
- It reports the first problem per entry, not every field's (Strapi lists all): enough to say
  what to fix; the edit view shows the rest when opened.

### Partial failure: all or nothing (Q1)

`publish_entries` with several ids checks every entry before writing (step 4 of
`publish.md`) and refuses the whole call when one breaks a rule:
`Orbit (draft): Description is required`. Nothing is published. The web avoids it by sending
only the entries the table showed ready; if an entry changed in between (someone emptied a
field), the call fails, the toast shows the message, and the table refreshes. Same as Strapi's
server. Unpublish of a mixed selection skips the never-published ones (not a failure).

### Web (list view, `ListView.tsx` and new components)

- `BulkBar` (01's selection bar) gains **Publish** and **Unpublish** on D&P types, for roles
  that may publish (Super Admin, Editor; hidden for authors, chunk 09 generalises). Publish shows
  when a selected entry isn't Published; Unpublish when one is Published or Modified.
- `BulkPublishDialog` (Ark UI Dialog, Strapi's layout and words): calls `check_publish` on open
  and on **Refresh**; the 2×2 summary from the list rows' `status` and the problems; the table
  with checkboxes (entries with a problem can't be ticked; Already Published unticked), title,
  status badge, publication status ("Ready to publish", "Ready to publish changes", "Already
  published", or the problem in red), an "Edit" icon opening the entry in a new tab. **Publish**
  → confirm "Publish N entries?" → `publish_entries` with the ticked, ready ids. Afterwards the
  selection keeps the entries not published; a toast "Published N entries".
- `BulkUnpublishDialog`: confirm "Unpublish N entries? They stay as drafts." →
  `unpublish_entries`; toast "Unpublished N entries".
- The rows' badges update live (`status.md`).

## How it is checked

- Scenario `bulk`: `check_publish` reports Orbit's missing description and Launch ready; both
  together refused, naming Orbit, nothing published; Launch alone published; bulk unpublish of
  both removes both English published rows and leaves the French one.
- Browser: the dialog's four counts and table on the article list (en) with a draft, a Modified
  and a Published entry and one missing its description.

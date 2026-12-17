# The History page (web)

## What Vantage already does

- The WebSocket API serves `history_version` as a read-only entity: windows of rows, server
  filters and sort, live inserts (a new version appears in an open list), refusals with the
  rule's reason (`vantage-api`, `vantage-client`).
- `useWindow` reads one page of a long list; `lengthExact` says when the count is real.
- Script actions as runs: `db.run.version_preview.start({ version_id })` returns a typed result
  (`returns:`); `restore_version` the same.
- 02/04/05's edit form components (fields, components, dynamic zones) and 06's status badge
  already exist on the web; the preview renders them read-only.
- 07's side-by-side "Changed" tags compare values by path (`translation_items` paths).
- 09's `record_actions` says per draft row whether the person may edit it (`save_entry`).

## What Strapi does

- Entry point: the edit view's header menu, **Content History** (clock icon,
  `components/HistoryAction.tsx`), disabled while creating an entry and for a locale not saved
  yet.
- Route `…/collection-types/:slug/:id/history` (single types `…/single-types/:slug/history`),
  `?id=<version>` selects one; without it, the newest (`pages/History.tsx`).
- Left: the selected version read-only, in the edit view's layout
  (`components/VersionContent.tsx`, `VersionInputRenderer.tsx`): every field, components and
  dynamic zones, relations with "N missing relations", media with "N missing assets"; fields
  added since are marked **New field**; a section **Unknown fields** lists fields deleted or
  renamed since, with the note that they won't be restored.
- Header (`VersionHeader.tsx`): back link **Back**; title = the version's date and time;
  subtitle "<main field> (<type>), in <locale>"; **Restore** (disabled for the current version
  or without update permission).
- Right sidebar **Versions** (`VersionsList.tsx`): cards newest first, 20 per page, **Show
  newer versions** / **Show older versions**; each card: date and time ("(current)" on the
  first of page 1), status badge, "<time ago> by <author>", the source (Admin panel, Admin API,
  Content API, MCP).
- Loading: a page spinner; failure: the generic error page; no read permission: back to the
  Content Manager.
- History is only for content types (`api::`).

## Anti-patterns

- Strapi's list says *where* a change came from (Admin panel, Content API) but not *what*
  happened (saved, published, restored); ours says what happened and which fields changed
  (Q3, answered: what happened only, no source).
- Pages of 20 with "Show older versions": ours is one scrolling list read in windows.

## Our design

### Route and entry point

- `/content-manager/collection-types/:type/:documentId/history?locale=<code>&version=<id>`;
  single types `/content-manager/single-types/:type/history?locale=<code>&version=<id>`.
  Without `version`, the newest is selected (URL replaced, Strapi's behaviour).
- The edit view's header menu gets **Content History** (lucide `History` icon), disabled for an
  unsaved entry or locale. Shortcut: none (02's shortcuts stay).
- Who opens it: anyone who can read the entry; a pure author on someone else's entry gets 09's
  403 state (`NoPermissions`).

### API (`api/admin.yaml`)

- Entity **`history_versions`**: `observe: history_version`,
  `deny: { actions: [insert, update, delete] }`,
  `params.columns: [entry_type, document_id, locale, status, event, taken_at, author_id,
  author_name, changed_fields, restored_from, expires_at]` (never `data`, which can be tens of
  KB), `filter: [entry_type, document_id, locale, author_id]`, `default_sort: -taken_at`.
- `actions:` add `restore_version`, `version_preview`, `snapshot_version` (called by the edit
  view after each successful Save, snapshots.md).

### Action `version_preview`

`kind: script`, read-only. Params: `version_id`. Returns:

```
entry:   { type, document_id, locale, title }      # title from the snapshot's main field
fields:  [ { path, label, kind, value, changed, added } ]       # snapshot_items order
unknown: [ { path, label, value } ]                 # in the snapshot, not a field any more
missing_relations: int, missing_assets: int         # 0 until chunks 03 / 08
current: bool                                       # the newest version and the draft still matches it
```

- `changed`: the value differs from the **previous** version's (by path; a path only in this
  version is changed). `added`: today's field the snapshot doesn't have (Strapi's "New
  field"); shown empty.
- Refusals: `fail("This version no longer exists")` (gone or not readable, 09 Q8).
- The web renders `fields` with the edit form's read-only components, grouped by the path's
  first segment (component and zone sections, collapsed as in the edit view).

### Screen (mockups/history.html)

- **Header**: **← Back** (to the edit view, same locale); title the version's date and time
  ("17 Dec 2026, 14:05"); subtitle "Orbit (Article), in English (en)"; on the right
  **Restore** (primary). Restore is disabled on the current version (hint "This is the current
  version") and when `record_actions` doesn't give `save_entry` (hint "You can't change this
  entry").
- **Preview** (left): the read-only form; changed fields carry a **Changed** tag (ours, as in
  07); added fields a **New field** tag; then **Unknown fields** with "These fields were
  removed from the content type and won't be restored."; missing relations/assets counts when
  03/08 exist.
- **Versions** (right sidebar, newest first, scrolling): each card: date and time, "(current)"
  on the newest; the status badge (06's Draft / Modified / Published; none on types without
  draft & publish); what happened (Saved, Published, Unpublished, Discarded changes, Restored
  from <date>, Created); "3 hours ago by Ed Editor" (no "by" when unknown); for saves, the
  changed fields ("Name, Perks › Text", cut to two lines). The selected card is highlighted;
  clicking a card selects it (URL `version=`). Live: a new version slides in at the top while
  the page is open.
- **Locale**: the page shows one locale's history (the edit view's locale); a locale picker in
  the header switches it, as the edit view's does.

### States

| state | what shows |
|---|---|
| loading | skeleton cards and a skeleton form |
| no versions yet (rare: the baseline and the creating actions write one; an entry edited only on the desktop since the baseline was purged) | "No versions yet. A version is kept each time this entry is saved, published, unpublished or restored." and **Back** (the approved wireframe's extra line about "a few seconds" is dropped: no background worker) |
| the version in the URL is gone (expired, or not readable) | the newest is selected and a notice "That version is no longer kept." |
| list failed to load | "Couldn't load the history." with **Try again** (`db.reconnect()` / reload the window) |
| preview failed | in the preview area: "Couldn't show this version." with **Try again**; the list stays |
| restore refused | error toast with the reason; nothing changes |
| not allowed to read the entry | 09's 403 state |
| connection lost | 01's connection banner |

## How it is checked

- `scenarios/content-history.yaml`: `preview-shows-changes-and-unknown-fields` (the action's
  answer).
- Web, in the browser: open from the edit view; select versions; Restore enabled and disabled
  (current, reviewer, other author's entry as a pure author: 403); the empty state on a new
  entry; a new version appearing live after a save in another tab; `smoke.mjs` on the API.
- Access: `tests/access/history_version.yaml` (who reads which versions; writes refused over the
  API by `deny:`).

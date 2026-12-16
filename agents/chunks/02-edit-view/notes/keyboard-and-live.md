# Unsaved-change guard, keyboard shortcuts, next/previous entry, live banner

The guard is Strapi's; the shortcuts are partly Strapi's; next/previous and the live banner are
ours (accepted 2026-12-16, chunks.md "Our additions"). Q3 and Q4 answered 2026-12-16.

## What the user sees in Strapi

- **Unsaved changes**: leaving the edit view with changes (Back, the menu, another locale, a
  link) opens a dialog **Confirmation** — "You have unsaved changes, are you sure you want to
  leave?" — **Cancel** / **Confirm** (red). Closing or reloading the tab shows the browser's own
  prompt. Confirm drops the changes.
- **Shortcuts** (`EditView/utils/keyboardShortcuts.ts`): ⌘/Ctrl+Enter and ⌘/Ctrl+S save the
  draft; ⌘/Ctrl+Shift+Enter publishes (chunk 06). The Save and Publish buttons' tooltips say so.
  In the Blocks editor ⌘B/I/U/E and ⌘⇧S format text.
- No next/previous entry, no notice when someone else changes the entry: the second save
  silently overwrites the whole form of the first.

## What the original's code does

- `admin/src/components/Form.tsx:Blocker`: `useBlocker` when the form is modified and not
  submitting, `useWarnIfUnsavedChanges` (beforeunload); `EditView/components/Blocker.tsx` resets
  the form on proceed.
- `DocumentActions.tsx:UpdateAction`: a window `keydown` listener for the save shortcut, skipped
  when Save is disabled or a relation modal owns it.

## Anti-patterns

- **Concurrent edits lost without a word** (the whole form is saved, last save wins). → Only
  changed fields are saved (`$flash()`), so edits to different fields both survive; on the same
  field the later save wins (the user's choice, Q3), and the banner says so before it happens.
- **Going through a list means Back, click, Back, click.** → Next/previous in the edit view.

## What Vantage already does

- Live updates: the API pushes every write to the row (other editors' saves, the desktop,
  actions) to the open record (`notify: true` on Postgres). Nothing to build on the server.
- The client's edit draft (`useServo`): fields not dirty show the live value; dirty fields keep
  the user's value; `$dirty(field)`, `$revert(field)`, `$isDirty`. Deleted rows arrive as a
  missing record.

## Our design (web)

- `useUnsavedGuard(dirty)`: react-router `useBlocker` + `beforeunload`, from `$isDirty` (or the
  create form's own dirty flag); Strapi's dialog and words (Ark UI Dialog). Guards Back, menu,
  ⌘K palette, locale switch, next/previous, Duplicate. Not during a save.
- `useEditShortcuts` (Q4, decided by the coordinator):
  - ⌘/Ctrl+S and ⌘/Ctrl+Enter → Save (when enabled; `preventDefault` so the browser's "save
    page" never opens); ⌘/Ctrl+Shift+Enter → Publish (chunk 06; until then nothing);
  - ⌘/Ctrl+Alt+↓ / ↑ → next / previous entry, everywhere (also inside fields);
  - `J` / `K` → next / previous when focus is outside any field or editor;
  - `?` opens a small "Keyboard shortcuts" sheet (with ⌘K from 01). Tooltips on Save and the
    arrows show the keys.
- **Next / previous** (`EntryNavigator` in `EditHeader`): "‹ 3 of 11 ›" next to the title on
  collection types. The edit URL carries the list's query (`list=` with locale, sort, filters,
  search, page size) so the order is the list's; the neighbours come from the same collection
  (`where`/`sort` as the list), read as one window around the entry. Disabled at the ends;
  guarded by `useUnsavedGuard`. Opened without a list (direct link, ⌘K): the type's default
  sort in the locale.
- **Live banner** (`ChangedElsewhereBanner` above the form). The form's record is live; when a
  write that isn't this tab's own `$flash()` arrives (its `updated_by_id`/`updated_at` differ
  from what our last save returned):
  - form clean → the form simply shows the new values; a quiet line "Updated by Sam just now"
    for a few seconds;
  - form dirty, Sam changed other fields → their new values appear in those fields; amber
    banner "Sam saved this entry just now; their changes are in. Your unsaved changes are kept."
  - form dirty, Sam changed a field I have also changed → that field gets a marker "Sam also
    changed this: <their value>" with **Use theirs** (`$revert(field)`); the banner adds "If you
    save, your version of Title replaces Sam's." Save is never refused.
  - entry deleted → red banner "Sam deleted this entry." with **Back to the list**; Save
    disabled; the form stays readable so the text can be copied.
  - "Sam" is `updated_by.name`; desktop or unknown → "Someone". The status badge and the
    Information box follow live too.
  - To know which fields Sam changed, the banner compares the live row with the values the form
    loaded (kept when the record first loads and after each own save).

## How it is checked

- Scenario `save-stale-copy` (`tests/scenarios/edit-entries.yaml`): two editors save different
  fields of one draft, both survive; then both change the title, the later wins and is stamped
  with its author.
- Browser, two tabs signed in as two admin users (test users added in ours): clean and dirty
  forms, a clash on one field and Use theirs, a delete; next/previous through a filtered list
  with both key sets; the guard on Back, reload and ⌘K.

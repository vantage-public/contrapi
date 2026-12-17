# Entries in a release: add, remove, change, and what happens when the entry changes

## What Vantage already does

- Row and toolbar actions on API entities, `$actions` per record, `fail()` sentences to the
  web (`vantage-api`); bulk selection is the web list's own (01, 06 bulk.md).
- Readiness on read (model.md): an edited, discarded or published draft changes nothing stored
  in a release, so Strapi's whole "revalidate on draft change" path is not needed.
- `atomic: true` for the delete actions that also remove planned release entries.

## What Strapi does

- **Add from the edit view** (`admin/src/components/ReleaseActionModal.tsx`, header action
  "Add to release", draft & publish types only, disabled for a document not saved yet):
  "Select a release" (pending releases that don't hold this entry yet:
  `hasEntryAttached: false`), "What do you want to do with this entry?" Publish / Unpublish,
  Continue → "Entry added to release". No releases: "No available releases. Open the list of
  releases and create a new one from there." + "Open the list of releases".
- **Add from the list** (bulk action "Add to release"): same dialog, "these entries"; result
  "Successfully added to release." + "{n} out of {total} entries were already in the
  release." (`services/release-action.ts` `createMany`: duplicates skipped and counted).
- The action points at the **document in the list's or edit view's locale** (one action per
  document × locale). Single types: the document of that locale (`prepareAction`).
- **Edit view panel** (`components/ReleasesPanel.tsx`): "Will be published in" / "Will be
  unpublished in" each pending release with its schedule ("{date} at {time} ({offset})"), a
  menu: "Remove from release", "Edit release" (opens the release). "Not ready to be published
  in" when the entry isn't ready.
- **List column** "To be released in" (`components/ReleaseListCell.tsx`): "{n} releases" with a
  popover listing them.
- **Release detail**: change an entry's action Publish ↔ Unpublish (`update`, re-validates),
  remove an entry (`delete`), "Open entry".
- **Validation on add** (`services/validation.ts`): content type has draft & publish; a
  collection type needs a document id; not already in this release ("Entry with documentId …
  already exists in release …"). An entry may be in **several** releases.
- **Entry deleted** (`middlewares/documents.ts` `createDeleteActionsOnDelete`, `bootstrap.ts`
  `afterDeleteMany` for locale deletes): its actions leave every **planned** release, after
  the commit, not awaited; frozen releases keep theirs ("Deleted entry" in the detail).
- **Entry edited or draft discarded**: actions revalidated (stored `isEntryValid`).
- **Content type loses draft & publish** or is deleted: its actions leave planned releases.

## Anti-patterns

| Strapi | ours |
|---|---|
| Cleanup of deleted entries' actions after the commit, not awaited, logged on failure (a crash leaves orphans) | the delete actions remove the planned release entries in the same atomic body; an entry deleted another way (desktop) shows as "This entry no longer exists" and is never published by accident |
| Revalidation middleware on every update/discard | nothing: readiness is read live |
| A technical message for duplicates ("Entry with documentId … already exists in release with id 4") | "This entry is already in the release" |

## Our design

### Actions (all `kind: script`; the API lists them)

| action | params | does | refusals (exact text) |
|---|---|---|---|
| `add_to_release` | `release_id`, `type` (content type), `document_ids` (array, ≤ 100), `locale` (opt.), `action_type` (`publish`/`unpublish`) | one `release_action` per document in that locale (single types: the document of the locale), `entry_title` from the draft; duplicates skipped and counted; `atomic: true` | "Pick a release"; "This release has already run"; "{Type} has no draft & publish"; "You may not publish entries in French (fr)" (rights.md); "A release holds at most 100 entries"; "An entry to add no longer exists" |
| `remove_from_release` | `action_id` | deletes the action of a planned release | "This release has already run"; rights as above for that entry's locale |
| `set_release_action_type` | `action_id`, `action_type` | Publish ↔ Unpublish | as above |

`add_to_release` returns `#{ added, already_in_release, total }` (Strapi's "{n} out of
{total} entries were already in the release.").

Locale: the edit view sends its locale; the list sends the list's locale; an unlocalized type
sends none. Adding "all locales" at once is not in Strapi; not ours either.

### Entry deleted

- `delete_entries` (01/09) and `delete_locale` (07, desktop) delete the matching **planned**
  `release_action` rows inside their atomic body: by `entry_type` + `document_id` (+ `locale`
  for one language version). Frozen releases keep theirs (titles kept in `entry_title`).
- Any other delete (the desktop binder: break-glass) leaves the action; `check_release` reports
  "This entry no longer exists", which blocks an all-or-nothing release until someone removes
  it, and the run never publishes it.
- Deleting a locale in 07 (`delete_locale`) removes that locale's planned actions in every
  release.

### Entry changed

Nothing happens to the release: its readiness is recomputed whenever the release page, the
Releases list or the edit view panel reads it, and the run checks again before writing.
Publishing the entry by hand meanwhile is fine: the release later publishes the then-current
draft (Strapi does the same).

### Content types

Draft & publish per type is YAML (`content::draft_and_publish()`); turning it off for a type
is a code change, reviewed by a person: the implementer adds no cleanup for it. `add_to_release`
refuses such types.

## Scenario

`scenarios/releases.yaml`: `add-entries` (bulk add with a duplicate counted, single type,
unlocalized logo with no locale), `entry-deleted` (delete_entries removes the planned action,
the frozen release keeps its record), `entry-deleted-on-desktop` (left in place: blocks with
"This entry no longer exists"), `remove-and-switch`.

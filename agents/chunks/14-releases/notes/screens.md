# Release screens (web) and their actions

Wireframes in `mockups/`, all approved 2026-12-17 (`*.approved.png`). **Schedule elements in
them are not built** (scheduling postponed, the user 2026-12-17): the Schedule column, dates,
Overdue, the schedule picker, timezone, "Scheduled for", missed-schedule wording and the
early-publish confirmation. Strapi's screens weren't seen running (paid
feature, no licence): structure and words come from `admin/src/pages/ReleasesPage.tsx`,
`ReleaseDetailsPage.tsx`, `components/ReleaseDrawer.tsx`, `ReleaseActionModal.tsx`,
`ReleasesPanel.tsx`, `ReleaseListCell.tsx`, `Widgets.tsx` and `translations/en.json`.

## What Vantage already does

- Live lists over the WebSocket API; server-side sort, filter and paging (`vantage-client`,
  windows); runs with a typed `result` for Publish (`vantage-api`, `returns:`).
- The desktop: plain binder pages `page/releases.yaml` (release, with an Actions tab) for
  admins, a "Publish now" row entry; nothing custom.
- Ark UI web components already built in 06/07/09: the publish validation table, dialogs,
  status chips, locale chips, Home sections. Reuse them.

## The screens

### 1. Releases list (`/plugins/content-releases`, left nav "Releases")

Strapi 5.66: header "Releases", "{n} releases", button "New Release" (needs manage right);
filters Status, Release mode, Scheduled for, Released on; sort (Scheduled date earliest /
latest, Most recent updates, Oldest updates, Most recently created, Name A–Z, Z–A); table
columns name, status, schedule ("Not scheduled" or date/time/offset), entries ("{ready} of
{total} ready" while planned, "{n} entries" when frozen), release mode ("All required" /
"Allow partial"); empty "No releases"; pagination with page size.

Ours: the same, with one change: two tabs **Planned** and **Done** (Strapi before 5.x had
Pending/Done tabs) instead of the Status filter's Ready/Blocked options, because Ready and
Blocked are computed per page (`release_readiness`), not stored. Within Done, the status
filter is Done / Partial / Failed (stored). Default sort: Planned by most recent updates, Done by released date latest. (Postponed:
schedule column and sort, "Overdue".)

Status chips: Empty (grey), Ready (green), Blocked (orange), Done (green), Partial (orange),
Failed (red), Overdue (red outline).

### 2. New / Edit release (dialog; Strapi's drawer)

"New release" / "Edit release": "Release name"; (postponed: "Schedule": checkbox "I don't have a release
date yet" (checked = no date), Date, Time (24 h, 15-minute steps), Timezone (IANA names with
today's UTC offset, default the browser's zone, Q6)); "Release mode": "Require every entry to
be ready" (default) — "Nothing is released unless every entry is ready at the scheduled
time." / "Release all ready entries" — "Releases entries that are ready and skips the rest
at the scheduled time." (Q2). Buttons Cancel, "Create release" / "Save". Errors under fields:
"Give the release a name", "A planned release is already called "{name}"", "The scheduled
time has already passed".

Action `save_release` (kind script, `atomic: false`, single write): params `id` (opt.),
`name`, `release_mode`. (Postponed: `scheduled_at`, `timezone`, `scheduled_by_id`.) Returns `#{ id }`. Rights: `may_publish`. The hook holds
the data rules (model.md).

Action `delete_release(release_id)` (`atomic: true`: the release and its actions together):
planned only; confirm text "Are you sure you want to delete this release?".

### 3. Release detail (`/plugins/content-releases/:id`)

Header: name; subtitle "{n} entries" (postponed: "Scheduled for …") or, frozen,
"Released on …" / "Ran on …" with "Released {released} of {total} entries", "{skipped}
skipped" or "Nothing was released". "Created … by {name}". Buttons: Refresh (not needed: live;
dropped), "Publish" (planned, may publish every entry), menu Edit / Delete (planned, manage).
Publish disabled with its reason: "This release is empty." / "Some entries aren't ready. This
release only publishes when every entry is ready." / "Nothing in this release is ready to
publish."

Body: "Group by" Content-Types (default) / Locales / Actions; tabs **All, Ready, Not ready**
(planned) or **All, Released, Skipped** (frozen), each with its count. Table per group:
name (entry title, "Untitled", or "Deleted entry"), locale, content-type, action (Publish /
Unpublish toggle while planned, read-only frozen), status (Ready / "Not ready" + the reason
sentence; frozen: Done / "Validation error" / "Waiting on other entries" / "Server
unavailable" / "Error" / "Not allowed" (ours) with the reason), row menu "Open entry",
"Remove from release". Empty: "This release is empty. Open the Content Manager, select an
entry and add it to the release." + "Open the Content Manager"; frozen empty "This release
ran with no entries."

Strapi's "Why … isn't ready" drawer (`EntryReasonDrawer.tsx`, 624 lines: every field error,
previous/next) is replaced by the reason sentence in the row and "Open entry", which lands on
the edit view where 06 already shows the error under its field (Q10).

Reads: the `releases` entity (one record), `release_actions` filtered by `release_id`, and
`check_release(release_id)` for readiness (re-run when an action or a draft in it changes:
the page listens to the release's actions and re-asks on change; a draft edited elsewhere
shows on the next open or Refresh-on-focus).

"Create release from skipped" (frozen Partial / Failed, `CreateReleaseFromSkippedDrawer.tsx`):
action `release_from_skipped(release_id, name, action_ids?)`, name default "{name} - skipped
entries", copies the skipped entries that still exist into a new planned release
(`atomic: true`), the source untouched (Q11).

### 4. Add to release (dialog from the edit view and the list's bulk bar)

Edit view: a header button "Add to release" (draft & publish types, saved documents, shown
when the person may publish this language). List: bulk bar "Add to release" beside Publish /
Unpublish. Dialog: "Add to release"; "Select a release" (planned releases without this entry
in this locale, `entry_release`); "What do you want to do with this entry?" / "… these
entries?" Publish (default) / Unpublish; Cancel, Continue. Toasts: "Entry added to release";
bulk "Successfully added to release." + "{n} out of {total} entries were already in the
release.". No release: "No available releases. Open the list of releases and create a new
one from there." + "Open the list of releases" (ours: also "New release" inline, Q12).

### 5. Edit view panel "Releases" (authors too, read-only: Q1)

In the edit view's side panel (06's Information box column), for documents in planned
releases (`entry_release` for this document and locale): per release "Will be published in"
/ "Will be unpublished in" {release name} (postponed: its date),
"Not ready to be published in" when this entry blocks it, menu "Remove from release", "Edit
release" (opens the release page).

### 6. List column "To be released in"

On draft & publish types' lists: "{n} releases" (none: empty), popover listing the release
names with their dates. One `entry_release` query for the page's document ids and locale.

### 7. Home: "Upcoming releases" (**postponed** with scheduling)

Strapi's widget (`Widgets.tsx`, "Upcoming releases", "Open Releases", "No releases"): the next
5 planned scheduled releases with their date and status chip. Added as a section of 09's
Home for may-publish roles.

## Desktop

`page/releases.yaml`: a binder over `release` (columns name, state, release mode, scheduled
at, timezone, released at, totals) with an Actions tab (relation), the "Publish now" row entry
and Delete; `release_action` stays reachable through the tab. Menu entry under Content.

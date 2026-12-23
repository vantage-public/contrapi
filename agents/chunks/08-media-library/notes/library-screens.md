# The Media Library page, and the file details

## What Vantage already does

- The admin (desktop): binders over `file`, `folder` (a tree page) and `file_usage`, with
  search, sort, filters and the relation tabs; uploads there use a `type: file` form field and
  `put_file` (files.md, "Upload on the desktop") through the same derive step as the web. No
  screen work beyond the page YAML.
- The web client: live lists over entities (`files`, `folders`, `file_usage`), `$actions` per
  record, actions as runs. Every picture comes from the row's stored public address (`url`,
  `formats.thumbnail.url`): no cookie, no route, no bucket read. Download is
  `<a href={url} download>` (a cross-origin `download` attribute is ignored by browsers, so
  images open in a tab; Q20 if a forced download matters); Copy link copies `url`.
- Sorting, filtering, paging on the server (vantage-web: leave them to the server).

## What Strapi shows (5.58 = 5.66's new page, from the source; the live page was not opened, Q14)

- Header "Media Library" with the folder title and its menu; toolbar: search ("Search for an
  asset", scope "Search all media" vs this folder), Filter (Type: Picture, Video, Audio,
  Document, Folder; Creation date and Last modified: is / is not / within the last / not within
  the last, presets 1 day … 1 year, a date range; Usage status: Used / Unused), Sort
  ("Sort: {active}": Most recent uploads (default `createdAt:DESC`), Oldest uploads, Most recent
  updates, A to Z, Z to A, File size ascending/descending; Folders: On top / Mixed with files),
  view toggle Grid / Table, "Upload" menu (Upload from device, Import from URL), New folder.
- Grid: "Folders ({count})" cards, then "Assets ({count})" cards: preview, name, extension and
  size, a checkbox on hover, a "More actions" menu (Edit, Copy link, Download, Move, Delete);
  infinite scroll ("Loading more assets..."). Table: name, creation date, last modified, size,
  actions.
- Selection: "{count} items selected", Select all, Clear selection, bulk Move and Delete.
- Drag files from the desktop anywhere on the page: "Drop here to upload to {folder}".
- Empty: "No assets yet · Get started by uploading assets or creating a folder."; filtered
  empty: "No items matched current filters" with Clear filters; search empty: "No assets or
  folders match "{query}""; error: "An error occurred while fetching assets." Read-only folder
  or file indicators for people without update rights.
- Details drawer (right side): preview, "File info" (size, dimensions, date, extension, asset
  ID, location/folder, created by), fields File name, Alternative text ("This text will be
  displayed if the asset can't be shown."), Caption, Location (folder), buttons Save, Replace
  media, Download, Copy link, Delete, Crop & Focus area; "This asset is missing metadata".

## Our design (web; mockups `library.html`, `file-details.html`, `upload.html`)

Route `/media` in the web admin's left menu (Strapi's position: below Content Manager), with
`?folder=<id>&q=&type=&sort=&view=` in the URL so links and back work.

- Layout: folder tree left (Home, then folders, counts from `folder_tree_row`), main area with
  breadcrumbs, toolbar, folders row, files grid; details open as a right-side panel (Strapi's
  drawer) so the grid stays visible: keyboard ←/→ moves between files with the panel open.
- Toolbar: Search (this folder / everywhere toggle), Type chips (Images, Videos, Audio,
  Files), Date (uploaded within: day, week, month, year, custom), Usage (Used, Unused), Sort
  select (Strapi's seven orders; folders always shown first in their own row, so Strapi's
  "Mixed with files" option has nothing to mix and is left out), Grid/List toggle, "New folder", "Upload" (device, URL when Q6 allows).
- Card: thumbnail (`thumbnail` format, else the original for small images, else an icon by
  kind), name (middle-truncated so the extension shows), `PNG · 123 KB`, a dot for "not used"
  (5.66's usage), an amber dot for missing alt text (5.66's "missing metadata"); checkbox; menu
  Edit details, Copy link, Download, Move to…, Delete.
- List: thumbnail, name, type, size, dimensions, uploaded (relative date with the exact one on
  hover), updated, uploaded by, used in (count), actions.
- Paging: the server pages the list (60 per page, "Show more" button rather than infinite scroll
  so keyboard and screen-reader users can reach the end; Strapi's infinite scroll is an
  accessibility gap).
- Selection bar: "3 selected · Move to… · Delete · Clear".
- Drop files anywhere: an overlay "Drop to upload to <folder>".
- States: loading (skeleton cards), empty folder, no match (with Clear filters), error (with
  Retry), read-only (no upload or edit controls, a "Read only" chip) when the role can't write
  (access.md).

### File details (panel; `file-details.html`)

- Preview: the image (`large` or original), a video or audio player, and for other files an
  icon with "Open" (no PDF page rendering: the tool has no PDF reader installed). Dimensions, size, type, uploaded by and when,
  updated, folder, file id; formats listed with their sizes (ours: shows what was made).
- Fields: File name, Alternative text, Caption, Folder (select). Save (entity write of `name`,
  `alternative_text`, `caption`, `folder_id`; hook: name required, no `/`; the extension is not
  part of what the person edits, it is shown fixed after the field so it can't be lost).
- "Used in": the `file_usage` rows as links to the entries (opens the edit view in its locale).
- Buttons: Replace file (upload dialog for one file; same allowed kinds as the fields using it:
  an image used in an images-only field can only be replaced by an image), Download, Copy link,
  Delete (disabled with the reason when used, Q4).
- Replace: `start_upload` with `replace_of`; on confirm the file row keeps `id` and
  `document_id` (every entry keeps it), gets a new `hash`, new public keys and addresses (`url`,
  `formats`); the old public objects and the old original are deleted after the row points at
  the new ones (CDN copies of the old address may live on until their cache ends; nothing links
  to them). Toast "File replaced." (Strapi's words).

## How it is checked

Display and reads: `ui_read` / the web's gallery states; no scenario. The actions' writes and
refusals: `scenarios/media.yaml`.

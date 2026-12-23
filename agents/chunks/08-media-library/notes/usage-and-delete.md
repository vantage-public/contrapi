# Where a file is used, and deleting files

## What Vantage already does

- A `before_delete` hook on the table covers every path (grid, form, action, API) and its
  `throw` reaches the person (vantage-faq delete-while-used.md). Nothing else to build for the
  refusal.
- A query table (`postgres: rhai:`) serves "which rows use file N" with no stored state; a
  `rollup:` can't span six owner tables, the query table can.
- Object deletes: a row delete on `media_original` deletes the object; refused inside `atomic`.

## What Strapi does

- 5.58 (LaunchPad): no usage information at all. Deleting a file
  (`admin-file.destroy`, `assets.update` right, author only own) removes the provider files, then
  the row; the database cascade removes its `files_related_mph` rows, so every entry using it
  loses the image silently, a required `logo.image` included. The dialog says only "Delete this
  media file?".
- 5.66: `GET /files/:id/references` (`asset-references/`) lists entries and components using
  the file, the library has a "Usage status: Used / Unused" filter, and the drawer shows the
  list; it can't see image blocks. Delete still unlinks silently.
- Deleting a folder deletes every file and folder under it (`folder.ts:deleteByIds`), after
  checking the person may delete each file (`FolderContainsUnauthorizedAssetsError`).

## Our design

### `file_usage` (query table, Postgres)

One row per (file, place, entry row): `id` (`<file>:<table>:<row>`), `file_id`, `entry_type`
(content type key), `entry_document_id`, `entry_locale`, `entry_status`
(draft/published, from the row), `entry_title`, `field` (label: "Image", "SEO › Meta image",
"Testimonial › User › Image", "Images #2", "Content › image block"). A UNION over: the five
`*_id` columns (component rows lifted to their entry through 06's `entry_type`/`entry_id`
columns), `product_image`, and `article.content` image blocks (`jsonb_path_query` on
`$[*] ? (@.type == "image").image.id`). Read with `where("file_id", n)`; the library's
"Used / Unused" filter reads `file.use_count`, an `expr:` column `(SELECT count(*) FROM
file_usage_flat WHERE …)` over a plain SQL view `file_usage_flat` (schema.sql) holding the same
UNION, so the list filters in SQL.

Rights: the query table is on `contrapi` and lists entries; it is narrowed like `entry_queue`
(owned: an author sees only uses in their own entries, plus a count "and 3 entries you can't
open").

### Deleting (Q4 answered 2026-12-22: refuse while used)

- `file.before_delete` counts `file_usage_flat` rows:
  `This file is used in 3 entries (Article "Content delivery", …). Remove it from them first.`
  The delete dialog shows the list first and disables Delete; bulk delete names the used files
  and deletes none (all or nothing, Vantage's delete_all rule).

The delete action `delete_media` (`kind: script`, params `file_ids`, `folder_ids`, label
"Delete"): checks every file the folders contain too (recursively), refuses as above or for
rights (access.md) before deleting anything; then deletes the `file_format` rows and the `file`
rows (one `atomic` block), then, outside the transaction, the objects through
`media_forget(keys, original_key)`: the public objects (`public_file` row deletes of the
original's and each size's key) and the private original. The row goes first, so a failure
leaves unreferenced objects, never a row pointing at a missing file (file-stores.md's rule).
The CDN may keep serving a deleted public address until its cache expires (a year): deleting
stops new uses, it doesn't recall copies already cached (a CDN invalidation is a manual step if
ever needed, Q19). Folders go after their contents, deepest first.

Confirmation (mockup `library.html` dialog): "Delete 3 items? 2 files and 1 folder (with 5
files inside). This can't be undone." Strapi's text "Delete {count} items?" kept as the title.

## Anti-patterns left behind

- Deleting what is in use, silently, including from published content.
- A whole folder subtree deleted behind one "Delete folder" click with no count of what is
  inside. Ours shows the counts.

## Scenarios

`delete-refused-while-used` (file 38 used by a SEO component → refused, message above; nothing
deleted), `delete-unused` (file and its variants gone), `bulk-delete-all-or-nothing`,
`delete-folder-with-used-file` (refused), `delete-folder-recursive` (empty subfolders and
unused files go).

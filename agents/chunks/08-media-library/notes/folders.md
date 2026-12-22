# Folders

## What Vantage already does

- A hierarchy in one table over a `parent` column: `kind: tree` on the desktop with drag to
  re-parent (vantage-components trees.md). The admin's folder screen is a `folder` tree page;
  nothing to build there.
- Hooks for the rules below, run on every write.

## What Strapi does

- `upload_folders` (`name`, `path_id` = max + 1, `path` = parent's path + `/` + path_id) and
  `upload_folders_parent_lnk`; files point at a folder through `files_folder_lnk` and copy its
  path into `files.folder_path`. Home is "no folder" (`folder_path` `/`).
- Create (`assets.create`): name required, no `/`, no space at either end, unique among its
  siblings: `A folder with this name already exists`, `name cannot contain slashes`, `name cannot
  start or end with a whitespace`; parent must exist.
- Rename and move (`assets.update`): the same checks, `folder cannot be moved inside itself`;
  a move rewrites `path` of the folder and every folder below and `folder_path` of every file
  below, in one transaction.
- Delete: recursive (usage-and-delete.md).
- Screens (5.58/5.66 new page): a folder tree on the left ("Media library folders", Home at the
  top, expand/collapse, spring-loaded expand while dragging), the folder's title with a menu
  (Rename folder, Copy link to folder, Delete folder, New folder), breadcrumbs, "Folders
  ({count})" cards before "Assets ({count})"; drag a card onto a folder in the tree or the grid
  to move; "Move to folder" dialog with a folder select; "New folder in {folderName}".
  Seed: `logos` (16 files), `users` (13), `meta-images` (6), all in Home; 8 files in Home.

## Our design

- `folder` (storage.md): `parent_id` is the truth; `path_id`/`path` kept for Strapi parity,
  written by the hook; files carry only `folder_id` (no `folder_path`).
- `folder` hooks (`content::folder_validate`): name trimmed check → `Folder names can't start or
  end with a space`; `/` → `Folder names can't contain /`; empty → `Name is required`; a sibling
  with the same name (case-sensitive, as Strapi) → `A folder named "logos" already exists here`;
  parent not found → `This folder no longer exists`; moving into itself or below →
  `A folder can't be moved inside itself`. `normalise`: `path_id` = max + 1 on insert, `path`
  from the parent; on a move, the action `move_media` rewrites `path` below (one SQL update by
  prefix, atomic).
- `folder_tree_row` (query table): each folder with `depth`, `child_count`, `file_count`
  (direct), for the tree and the cards.
- Actions: `create_folder` (`name`, `parent_id`), `rename_folder` (entity write of `name` with
  the hook is enough: `writable: [name]` on a `folders` entity), `move_media` (`file_ids`,
  `folder_ids`, `to_folder_id` or null for Home; refuses a folder into itself; atomic), delete in
  usage-and-delete.md. A file's folder can also change from its details (`folder_id`).
- Copy link to folder: the web address `/media?folder=<id>`.
- Web screens: the library page (library-screens.md), mockup `library.html`.

## Scenarios

`folder-create-duplicate-refused`, `folder-name-slash-refused`, `folder-move-into-itself-refused`,
`folder-move-rewrites-paths` (move `users` into `logos`: its `path` `/1/2`, files keep their
`folder_id`), `move-files-to-home`.

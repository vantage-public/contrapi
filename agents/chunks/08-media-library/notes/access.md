# Who may read, upload, change and delete media

## What Vantage already does

- One datasource rule (`datasource/contrapi.yaml`, keyed on `locale`) decides reads and writes
  of every guarded table by the session's roles (chunk 09). `file`, `folder`, `file_format`
  (through its reference to `file`), `product_image` and `file_usage` join it; nothing new is
  invented.
- `allow:` on an action hides and refuses it per session; `$actions` per record on the web.
- The desktop is never restricted (README decision): `desktop_full_access`.
- Access tests (`access_test_run`) check who reads and writes which record.

## What Strapi grants (reference DB, `admin_permissions`, plus `bootstrap.ts`)

| Strapi permission | Super Admin | Editor | Author |
|---|---|---|---|
| `plugin::upload.read` (open the library, pick files) | all | all | **own files only** (`admin::is-creator`) |
| `assets.create` (upload, create folders) | ✓ | ✓ | ✓ |
| `assets.update` (details, replace, crop, **delete**, move, rename/move/delete folders) | all | all | own files only |
| `assets.download`, `assets.copy-link` | ✓ | ✓ | ✓ |
| `configure-view`, `settings.read` | ✓ / ✓ | ✓ / – | ✓ / – |

Strapi has no reviewer or translator roles; folders have no owner check of their own beyond
the right.

## The rights (Q5 and Q7 answered 2026-12-22 as proposed)

| right | super_admin | editor | author | reviewer | translator |
|---|---|---|---|---|---|
| see the library and pick files | all | all | **all** (recommended; Strapi: own only) | all | all |
| upload, create folders | ✓ | ✓ | ✓ | – | ✓ |
| edit details, replace, move a file | all | all | own | – | own |
| delete a file | all | all | own (unused, Q4) | – | – |
| rename, move, delete a folder | ✓ | ✓ | own (created by them, and every file inside their own) | – | – |
| download, copy link | ✓ | ✓ | ✓ | ✓ | ✓ |

Why "author sees all": an Author in Strapi can't pick the company logo someone else uploaded and
uploads a duplicate; and our edit view must show the files already attached to an entry, which
the rule would hide (the public CDN address still shows the picture, but not its name or
alt text). Rights apply to the rows and to the actions that write the buckets; the public
objects themselves are readable by anyone with the address, as in Strapi. Languages don't apply: files aren't localized (`locale` NULL).

## How it is built

- The rule's `switch`: `"file" | "folder" | "product_image"` → owned; a new flag
  `reads_all = ["file", "folder", "file_format"].contains(table_name)` skips the author read
  narrowing (Q5 A); writes use `may_write` with `is_owned`, so an author changes only rows they
  created; `"file_usage"` → owned like `entry_queue` (uses in entries they can see).
- Translators: `may_write` lets a translator write only rows with their `locale`; files have
  none, so the rule gets a media clause: a translator may write `file`/`folder` rows they
  created, and insert new ones. Reviewers: no media writes (as for entries).
- Actions: `start_upload`, `create_folder` `allow:` `content::may_upload(session)` (super_admin,
  editor, author, translator); `delete_media`, `move_media` check each row through the rule
  (the write is refused with its reason) and say which items they couldn't touch before writing
  anything (Strapi's `FolderContainsUnauthorizedAssetsError`, in words: `You can't delete
  "logo.png": only its uploader or an editor can`).
- The web hides Upload, New folder, Delete, Move, Replace and the editable fields when
  `$actions` / the session's roles say so ("Read only" chip, 09's hiding-actions-and-403.md).

## How it is checked

Access tests in `tests/access/` (not scenarios): author reads all files, writes only own; author
can't delete another's file; reviewer uploads nothing; translator uploads and edits own;
editor deletes any unused file; the desktop deletes anything unused. The parked list is in
`scenarios/media-access.md` for the implementer to turn into access tests.

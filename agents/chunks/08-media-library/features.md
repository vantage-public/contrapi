# 08 Media Library: features

Where: **web** (creators, reviewers, translators work in the web admin, `web/admin/`), plus the
plain desktop binders over `file` and `folder` for the admin (no screen work there).

Studied 2026-12-22 from `refs/strapi/packages/core/upload` (5.66.0; LaunchPad runs 5.58.0, whose
Media Library page is already the new one, `useLegacyMediaLibrary` off, while the edit-view
media field and its picker are still the legacy components), the reference Postgres (`files`,
`upload_folders`, `files_folder_lnk`, `upload_folders_parent_lnk`, `files_related_mph`) and the
files in `refs/launchpad/strapi/public/uploads`. The running Strapi admin needs a Super Admin
registered again (it moved to Postgres), so the live screens were **not** opened: see Q14.

Storage re-specced 2026-12-22 on the owner's binding two-bucket design (storage.md): no copies
in Postgres, no media route. All five wireframes are approved (`mockups/*.approved.png`).

Built 2026-12-23 (implementer): GCS only, `auth: identity` everywhere, the local test buckets.
Scenarios in `tests/scenarios/media.yaml` (green, 38 steps), access tests in `tests/access/`
(file, folder, product_image, file_usage), probe `tests/admin_probe.mjs` mediaProbe, screenshots in
`shots/`. The web screens: `/media` (library, details panel, uploads), the picker, the media
fields of the edit view and the Blocks editor's Image; the desktop: Media Library › Files,
Folders, Product images.

| feature | frontend (Strapi) | backend (Strapi) | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| Storage (owner's design 2026-12-22): private bucket for uploads and originals, public bucket behind a CDN for the cleaned original and sizes, the full address stored in the row | | `services/provider.ts`, `upload.ts` | `files`, `formats` jsonb | built | | storage.md, infrastructure.md; auth per profile **Q17** |
| Infrastructure for the owner's Terraform: public bucket (everyone reads, Prod only), CDN with security headers, CORS, roles, Workload Identity | | | | specced | | infrastructure.md, deployment.md |
| LaunchPad's four frontends with full file addresses | | | | built | | serving-and-rest-shape.md "The four frontends": only Next needs a remote pattern; public path must avoid `/uploads/` (**Q16**) |
| Upload from the device (picker and drag and drop, several files) with per-file progress, cancel, retry | `pages/Assets/components/DropZone`, `UploadProgressDialog` | `admin-upload.upload`, `upload.ts:upload` | `files` | built | media.yaml#upload-* | upload-and-formats.md |
| Upload from URL(s), one per line | `ImportFromUrlDialog` | `admin-upload.uploadFromUrls`, `file.ts:fetchUrlToInputFile` (SSRF guard, 60 s) | `files` | postponed | | upload-and-formats.md "From a URL"; **Q6** |
| Type found from the bytes, not from the browser; invalid images refused | | `mime-validation.ts`, `image-manipulation.ts:isFaultyImage` | `files.mime` | built | media.yaml#upload-not-an-image | upload-and-formats.md |
| Size limit | `UploadTooLargeMessage` | `provider.checkFileSize` (1 GB default) | | built | media.yaml#upload-refusals | at most 100 MB (one PUT to the bucket); **Q2** |
| Image formats thumbnail 245×156, small 500, medium 750, large 1000 (only when the image is bigger; a size bigger than the original is dropped) | | `image-manipulation.ts` | `files.formats` | built | media.yaml#upload-jpeg, #size-bigger-than-original-dropped | upload-and-formats.md; Q3 answered |
| Size optimisation (quality 80) and auto-orientation (EXIF) | Settings page | `image-manipulation.ts:optimize` | store `plugin_upload_settings` | built | | always on in ours; metadata stripped (ours); settings page → YAML |
| Folder tree, breadcrumbs, folder in the URL | `FolderTree`, `FolderHeaderTitle` | `admin-folder.find`, `getStructure` | `upload_folders`, `*_parent_lnk` | built | | folders.md |
| Create, rename, move (drag onto a folder or "Move to folder"), delete folders | `FolderFormDialog`, `BulkMoveDialog`, `DeleteItemsDialog` | `folder.ts:create/update/deleteByIds` | `upload_folders.path` | built | media.yaml#folder-* | folders.md; **Q7** |
| Grid and table view, remembered per person | `ViewToggle`, `AssetsGrid`, `AssetsTable` | | | built | | library-screens.md |
| Sort: newest/oldest uploads, recent updates, A–Z, Z–A, size; folders on top or mixed | `SortMenu` | `admin-file.find` | `view_configuration` | built | | library-screens.md |
| Filter: type (picture, video, audio, document, folder), creation date, last modified, usage (used / unused) | `FilterMenu`, `FilterBadges` | `is-used-filter.ts` | | partly | | usage filter is 5.66, not in LaunchPad's 5.58 |
| Search in this folder / everywhere | `AssetsSearchInput`, `SearchScopeControls` | `$containsi` on name | | built | | library-screens.md |
| File details: preview, name, alternative text, caption, folder, size, dimensions, type, dates, creator; save | `AssetDetailsDrawer` | `admin-upload.updateFileInfo` | `files` | built | media.yaml#details-* | library-screens.md |
| Replace the file (same record, entries keep it) | drawer "Replace media" | `upload.ts:replace` (keeps hash and URL) | `files` | built | media.yaml#replace | library-screens.md: ours gives a new address |
| Download, copy link | drawer, card menu | `assets.download`, `assets.copy-link` | | built | | library-screens.md |
| Crop and focal point, "Save as copy" | `AssetCropEditor` | `upload.ts:replace` | `focal_point` | postponed | | **Q8** |
| Where a file is used (entries, fields), and "used / unused" | drawer (5.66) | `asset-references/` | `files_related_mph` | built | | usage-and-delete.md |
| Delete a file (and bulk delete): refused while used (Strapi unlinks silently) | `DeleteItemsDialog` | `admin-file.destroy`, `folder-file.deleteMany` | cascade on `files_related_mph` | built | media.yaml#delete-* | usage-and-delete.md; Q4 answered |
| Bulk select, bulk move, bulk delete | `BulkActionsBar`, `SelectionActions` | `actions/bulk-move`, `bulk-delete` | | built | media.yaml#bulk-* | library-screens.md |
| Empty, loading, error and read-only states | `EmptyState`, `ReadOnlyIndicator` | | | built | | mockups |
| Media field in the edit view: single, multiple (ordered, carousel), allowed types, required | legacy `MediaLibraryInput` | `entity-validator` | per field | built | media.yaml#field-* | media-fields.md |
| Media picker dialog: browse folders, search, filter, select one or many, upload inside it | legacy `AssetDialog` / 5.66 `AssetPickerDialog` | | | built | | media-fields.md; mockup picker.html |
| Drop a file straight onto a media field | 5.66 `AssetDropZone` | | | built | | media-fields.md |
| Image block of the Blocks editor (`article.content`) picks from the library | `BlocksInput` image | | `articles.content` JSON | built | | media-fields.md (02 shows them read-only today) |
| Media in publish, history, translation, releases, clone: references copied, never the file | | document-service | `files_related_mph` per row | built | media.yaml#publish-copies-link | media-fields.md "Copies" |
| Who may read, upload, edit, delete media (roles of 09) | | `bootstrap.ts` permission actions, `admin::is-creator` | `admin_permissions` | built | | access.md; **Q5** |
| Seed: 3 folders, 43 files, 72 formats (115 assets), 113 field values | | | export | built | | import.md, `seed/` |
| Shape chunk 10 answers: Strapi file object with full CDN addresses (as Strapi's cloud providers answer) | | `content-api.ts`, `sanitize` | | partly | | serving-and-rest-shape.md |
| SVG kept as vector, served with sandbox and nosniff headers from the CDN | | | | partly | | serving-and-rest-shape.md "SVG"; Q12 answered |
| Media settings page (responsive formats, optimisation, orientation) | `SettingsPage` | `admin-settings` | store | built | | chunks.md "Covered by Vantage YAML": the breakpoints are `app.media_formats` in application.yaml, read by the confirm action |
| Strapi AI alt text and captions | drawer, settings | `ai-metadata*` | | not yet | | on chunks.md's "Around the request" list; not in this chunk unless the user picks it |
| Configure view (page size, default sort) | `configure-view` | `view_configuration` | | built | | library-screens.md: the last sort and view are remembered per person in the browser; no settings screen |

Notes on `partly`:
- Filter: type, upload date (within the last day / week / month / year) and usage are built as
  chips and selects; Strapi's "is / is not" and custom date ranges, and "last modified", are not.
- Shape chunk 10 answers: `lib/media.rhai strapi_file` builds Strapi's file object from a row
  (full addresses); chunk 10 wires it into its REST answers.
- SVG: kept as vector and typed `image/svg+xml`; the sandbox and nosniff headers wait for the CDN
  (the public bucket's own address has none: infrastructure.md "The CDN").
- Not built in the admin: uploading from the desktop's form (the web library is the upload
  path); the desktop lists, edits details, deletes through delete_media, imports the demo files
  and rewrites addresses.

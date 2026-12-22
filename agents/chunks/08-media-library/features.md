# 08 Media Library: features

Where: **web** (creators, reviewers, translators work in the web admin, `web/admin/`), plus the
plain desktop binders over `file` and `folder` for the admin (no screen work there).

Studied 2026-12-22 from `refs/strapi/packages/core/upload` (5.66.0; LaunchPad runs 5.58.0, whose
Media Library page is already the new one, `useLegacyMediaLibrary` off, while the edit-view
media field and its picker are still the legacy components), the reference Postgres (`files`,
`upload_folders`, `files_folder_lnk`, `upload_folders_parent_lnk`, `files_related_mph`) and the
files in `refs/launchpad/strapi/public/uploads`. The running Strapi admin needs a Super Admin
registered again (it moved to Postgres), so the live screens were **not** opened: see Q14.

Status of every feature: `specced` unless noted; nothing is built. Scenarios are parked in
`scenarios/media.yaml` (they move to `tests/scenarios/` when the implementer starts).

| feature | frontend (Strapi) | backend (Strapi) | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| Storage: bucket for the uploaded original, our served copies in Postgres | | `services/provider.ts`, `upload.ts` | `files`, `formats` jsonb | specced | | storage.md; **Q1** |
| Upload from the device (picker and drag and drop, several files) with per-file progress, cancel, retry | `pages/Assets/components/DropZone`, `UploadProgressDialog` | `admin-upload.upload`, `upload.ts:upload` | `files` | specced | media.yaml#upload-* | upload-and-formats.md |
| Upload from URL(s), one per line | `ImportFromUrlDialog` | `admin-upload.uploadFromUrls`, `file.ts:fetchUrlToInputFile` (SSRF guard, 60 s) | `files` | postponed | | upload-and-formats.md "From a URL"; **Q6** |
| Type found from the bytes, not from the browser; invalid images refused | | `mime-validation.ts`, `image-manipulation.ts:isFaultyImage` | `files.mime` | specced | media.yaml#upload-not-an-image | upload-and-formats.md |
| Size limit | `UploadTooLargeMessage` | `provider.checkFileSize` (1 GB default) | | specced | media.yaml#upload-too-large | 20 MB per served copy; **Q2** |
| Image formats thumbnail 245×156, small 500, medium 750, large 1000 (only when the image is bigger) | | `image-manipulation.ts` | `files.formats` | specced | media.yaml#confirm-formats | upload-and-formats.md; **Q3** |
| Size optimisation (quality 80) and auto-orientation (EXIF) | Settings page | `image-manipulation.ts:optimize` | store `plugin_upload_settings` | specced | | always on in ours; metadata stripped (ours); settings page → YAML |
| Folder tree, breadcrumbs, folder in the URL | `FolderTree`, `FolderHeaderTitle` | `admin-folder.find`, `getStructure` | `upload_folders`, `*_parent_lnk` | specced | | folders.md |
| Create, rename, move (drag onto a folder or "Move to folder"), delete folders | `FolderFormDialog`, `BulkMoveDialog`, `DeleteItemsDialog` | `folder.ts:create/update/deleteByIds` | `upload_folders.path` | specced | media.yaml#folder-* | folders.md; **Q7** |
| Grid and table view, remembered per person | `ViewToggle`, `AssetsGrid`, `AssetsTable` | | | specced | | library-screens.md |
| Sort: newest/oldest uploads, recent updates, A–Z, Z–A, size; folders on top or mixed | `SortMenu` | `admin-file.find` | `view_configuration` | specced | | library-screens.md |
| Filter: type (picture, video, audio, document, folder), creation date, last modified, usage (used / unused) | `FilterMenu`, `FilterBadges` | `is-used-filter.ts` | | specced | | usage filter is 5.66, not in LaunchPad's 5.58 |
| Search in this folder / everywhere | `AssetsSearchInput`, `SearchScopeControls` | `$containsi` on name | | specced | | library-screens.md |
| File details: preview, name, alternative text, caption, folder, size, dimensions, type, dates, creator; save | `AssetDetailsDrawer` | `admin-upload.updateFileInfo` | `files` | specced | media.yaml#details-* | library-screens.md |
| Replace the file (same record, entries keep it) | drawer "Replace media" | `upload.ts:replace` (keeps hash and URL) | `files` | specced | media.yaml#replace | library-screens.md: ours gives a new address |
| Download, copy link | drawer, card menu | `assets.download`, `assets.copy-link` | | specced | | library-screens.md |
| Crop and focal point, "Save as copy" | `AssetCropEditor` | `upload.ts:replace` | `focal_point` | postponed | | **Q8** |
| Where a file is used (entries, fields), and "used / unused" | drawer (5.66) | `asset-references/` | `files_related_mph` | specced | | usage-and-delete.md |
| Delete a file (and bulk delete): refused while used, or Strapi's silent unlink | `DeleteItemsDialog` | `admin-file.destroy`, `folder-file.deleteMany` | cascade on `files_related_mph` | specced | media.yaml#delete-* | usage-and-delete.md; **Q4** |
| Bulk select, bulk move, bulk delete | `BulkActionsBar`, `SelectionActions` | `actions/bulk-move`, `bulk-delete` | | specced | media.yaml#bulk-* | library-screens.md |
| Empty, loading, error and read-only states | `EmptyState`, `ReadOnlyIndicator` | | | specced | | mockups |
| Media field in the edit view: single, multiple (ordered, carousel), allowed types, required | legacy `MediaLibraryInput` | `entity-validator` | per field | specced | media.yaml#field-* | media-fields.md |
| Media picker dialog: browse folders, search, filter, select one or many, upload inside it | legacy `AssetDialog` / 5.66 `AssetPickerDialog` | | | specced | | media-fields.md; mockup picker.html |
| Drop a file straight onto a media field | 5.66 `AssetDropZone` | | | specced | | media-fields.md |
| Image block of the Blocks editor (`article.content`) picks from the library | `BlocksInput` image | | `articles.content` JSON | specced | | media-fields.md (02 shows them read-only today) |
| Media in publish, history, translation, releases, clone: references copied, never the file | | document-service | `files_related_mph` per row | specced | media.yaml#publish-copies-link | media-fields.md "Copies" |
| Who may read, upload, edit, delete media (roles of 09) | | `bootstrap.ts` permission actions, `admin::is-creator` | `admin_permissions` | specced | | access.md; **Q5** |
| Seed: 3 folders, 43 files, 72 formats (115 assets), 113 field values | | | export | specced | | import.md, `seed/` |
| Shape chunk 10 answers: Strapi file object and `/uploads/<hash><ext>` | | `content-api.ts`, `sanitize` | | specced | | serving-and-rest-shape.md |
| Media settings page (responsive formats, optimisation, orientation) | `SettingsPage` | `admin-settings` | store | specced | | chunks.md "Covered by Vantage YAML": the breakpoints are `app.media_formats` in application.yaml, read by the confirm action |
| Strapi AI alt text and captions | drawer, settings | `ai-metadata*` | | not yet | | on chunks.md's "Around the request" list; not in this chunk unless the user picks it |
| Configure view (page size, default sort) | `configure-view` | `view_configuration` | | specced | | library-screens.md: the last sort and view are remembered per person in the browser; no settings screen |

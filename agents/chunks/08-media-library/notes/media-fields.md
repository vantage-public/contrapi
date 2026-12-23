# Media fields, the picker, and media in copies

## What Vantage already does

- A column with `references: { table: file, kind: has_one, name: image }` gives a dotted
  `image.url`, `image.name`, a relation tab on the desktop, and a dropdown in the desktop form.
  Nothing to build for the admin.
- Ordered child rows with a parent column and `position` are chunk 04's component pattern, and
  chunk 06/07/13/14 already copy component trees on publish, translate, restore and release
  through `lib/content.rhai` (`all_places()`, `publish_draft`, the tree walk). A media list that
  registers as a place is copied by all of them with no new code there.
- Hooks validate a row on every save (`content::validate`), the web shows `fail` texts whole.

## The fields (LaunchPad, from 01/04/05 notes and the schemas)

| owner (table) | field (Strapi) | our storage | multiple | allowed types | required | localized | where it shows |
|---|---|---|---|---|---|---|---|
| `article` | `image` | `article.image_id` → file | no | images, files, videos, audios | no | yes | article edit view; blog cards |
| `product` | `images` | child table `product_image` (`product_id`, `file_id`, `position`) | yes | images, files, videos | no | yes | product edit view; product page carousel |
| `logo` | `image` | `logo.image_id` | no | images | **yes** | (type not localized) | logo edit view; brands block, navbar, footer |
| `seo` (component; places article, blog_page, global, page, product_page) | `metaImage` | `seo.meta_image_id` | no | images, files, videos | no | follows its entry | SEO component |
| `person` (`shared.user`; places testimonial.user, section.users in form-next-to-section blocks) | `image` | `person.image_id` | no | images | no | follows its entry | testimonials, section |
| `social_icon_link` (in form-next-to-section blocks) | `image` | `social_icon_link.image_id` | no | images, files, videos, audios | no | follows its entry | form-next-to-section block |
| `article` | `content` (Blocks) image blocks | the file object embedded in the JSON, as Strapi does | per block | images | | yes | blocks editor |

Seed values: article 11, logo 16 (after the duplicate clean-up, import.md), product 24 link
rows on 20 rows, seo 24, person 38, social_icon_link 0.

Strapi's "type" of a file (`utils/typeFromMime`): `images` = `image/*`, `videos` = `video/*`,
`audios` = `audio/*`, `files` = everything else. Our `file.kind` (`lazy:` over `mime`, or an
`expr:` SQL CASE for filtering) gives the same four words.

### Schema

```sql
ALTER TABLE article ADD COLUMN IF NOT EXISTS image_id int REFERENCES file(id) ON DELETE RESTRICT;
ALTER TABLE logo    ADD COLUMN IF NOT EXISTS image_id int REFERENCES file(id) ON DELETE RESTRICT;
ALTER TABLE seo     ADD COLUMN IF NOT EXISTS meta_image_id int REFERENCES file(id) ON DELETE RESTRICT;
ALTER TABLE person  ADD COLUMN IF NOT EXISTS image_id int REFERENCES file(id) ON DELETE RESTRICT;
ALTER TABLE social_icon_link ADD COLUMN IF NOT EXISTS image_id int REFERENCES file(id) ON DELETE RESTRICT;
CREATE TABLE IF NOT EXISTS product_image (
  id text PRIMARY KEY,                -- "product_image:<16 hex>" like other component rows
  product_id int REFERENCES product(id) ON DELETE CASCADE,
  file_id int NOT NULL REFERENCES file(id) ON DELETE RESTRICT,
  position int NOT NULL,
  locale text, created_by_id text, updated_by_id text, created_at timestamp, updated_at timestamp
);
```

`ON DELETE RESTRICT` matches Q4's recommendation (a used file can't be deleted); with Strapi's
behaviour instead it becomes `SET NULL` / `CASCADE` and the hook in usage-and-delete.md goes.

`product_image` is registered as a place: `place("product_image", "product_id", "product",
"images", "Images", false)` in `content::all_places()`, listed in the editorial rule's owned
component tables (`datasource/contrapi.yaml`), in `entry_tree_row` (06's status view: adding or
removing an image makes the entry "Modified") and in `article`'s / `product`'s `postgres.listen`.

### Rules on save (`content::validate`, messages binding)

- The file must exist and be `ready`: `The chosen file is still uploading` / `The chosen file no
  longer exists`.
- Its kind must be allowed for the field: `<Field label> accepts images only` (or "images,
  videos and files", in the field's own words).
- Required (`logo.image`): enforced where 02 enforces required fields (on publish for D&P
  types, 06): `Image is required`.
- `product_image`: one file at most once per product row (`This file is already in the list`);
  positions contiguous from 1 (normalise).

## The web edit view (02's form, the media placeholder replaced)

Strapi's field (legacy `MediaLibraryInput`, what LaunchPad shows): an empty box "Click to add an
asset or drag and drop one in this area"; a filled single field shows the asset card (preview,
name, extension, size) with actions edit (opens the details), copy link, remove, and "Add more
assets" for a multiple field; a multiple field is a carousel "{n} of {m} slides" with previous
and next. 5.66 adds dropping a file straight onto the field and reordering.

Ours (mockup `media-field.html`):

- Single: the thumbnail card with name, `PNG · 1024×1024 · 123 KB`, alt text under it (or the
  amber "No alternative text" hint, as 5.66's "missing metadata" warning), buttons Replace
  (opens the picker), Edit details (the details dialog), Remove. Empty: a drop zone "Drop a
  file or choose from the library", with the allowed kinds in words.
- Multiple: a row of cards in order (not a carousel: every image visible), drag to reorder
  (keyboard: Move left/right), each with Remove; "Add from library" and the drop zone at the end.
- Dropping files on a field uploads them into the library's Home folder (Q15: or a folder per
  type) and selects them; progress shows on the card.
- Read-only (the person can't write the entry, 09): cards without actions.
- The value saves with the entry's Save like every other field (02): `image_id` in the entry's
  `writable`, `product_image` rows like other component rows (04's web-form save path).

## The picker (mockup `picker.html`)

Strapi (legacy `AssetDialog`): tabs "Browse" and "Selected files" ({count}); folder cards and
asset cards, filters, sort, search, grid/list, page size; "Add more assets" (upload inside the
dialog); Finish. Only allowed kinds are selectable; a single field allows one. Ours: the same
browse as the library page (folders, breadcrumbs, search, type filter preset to the field's
allowed kinds), selection with a counter, "Upload files" inside the dialog (the new files land in
the folder being browsed and are pre-selected), Cancel / "Add 2 files". For a multiple field the
selection order is the order added.

Who sees which files in the picker: Q5 (Strapi: an Author picks from their own uploads only).

## Image blocks in `article.content`

Strapi stores the whole file object inside the block (`{"type":"image","image":{id?, url,
alternativeText, width, height, formats…}}`; the seed's two image blocks per English and French
article carry `url: /uploads/rocket_4_55fae57ea4.png` and `dashboard_106c0d6b4b.png` (Strapi's
relative addresses; the import replaces them with our full addresses, import.md) but no
`id`). Ours keeps that JSON (02's storage, Strapi's format) and adds:

- The Image entry of 02's block menu opens the picker (images only, one file) and writes the
  Strapi object built from the `file` row, with its `id`.
- Because our replace gives a file a new address, the web editor and chunk 10 refresh an image
  block's object from the `file` row by `id` when they read it (one read for all blocks of the
  entry); a block without `id` (the seed) is matched once by `url` at import and given its `id`
  (import.md).
- `file_usage` finds them too (usage-and-delete.md), which Strapi 5.66 says it can't ("Assets
  placed inside formatted text aren't detected yet").

## Copies of an entry: media are references

| copy | what happens to media | through |
|---|---|---|
| publish (06), release publish (14) | the published row gets the draft's `image_id`; `product_image` rows are copied with the tree; files untouched | `publish_draft` (column copy + places) |
| discard draft (06) | the draft gets the published row's values back | same |
| create translation / fill from locale (07) | the new locale's row gets the source's `image_id` and copies of `product_image` rows: the same files (Strapi copies localized media links on "fill in"); 07's postponed "Media per locale" row becomes this | 07's create/fill copy |
| clone (02) | same files | clone_entry tree copy |
| history version (13) | the snapshot keeps file ids (and names for the preview); restore sets them back, and leaves out a file that no longer exists, counted in 13's "will be left out" line | 13's `getMediaRestoreValue` equivalent in restore |
| delete an entry (01/09) | its `product_image` rows go with it; files stay in the library | tree delete |

No copy ever duplicates bytes. Scenario: `publish-copies-link` (draft with image → publish →
both rows point at file 38; one `file` row, its variants unchanged).

## Anti-patterns left behind

- A single media field that can hold two files (the seed's logos 1, 3, 5, 7, 9, 11, 13 have two
  link rows; Strapi answers the lowest file id). Ours: one column can hold one id.
- Media links without a foreign key: a deleted file silently empties a required logo image.
- A carousel that hides all images but one in a field whose order matters.

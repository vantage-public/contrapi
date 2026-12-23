# Importing LaunchPad's media (one time, run by the coordinator)

## What Vantage already does

- `put_file` on an object-store table reads a file from the desktop's files folder (Project
  menu → Reveal Files Folder) and writes the object with the table's `cache_control`; the
  public table's `url` gives the address to store (file-stores.md). A server has no files
  folder.
- `ingress.sh` loads `tests/schema.sql` and `tests/seed.sql` (Postgres skill); `make_seed.py`
  already writes the seed SQL from each chunk's `seed/` JSON.

## What the reference holds

Exported read-only by `seed/export_media.py` (docker exec into `launchpad-postgres-1`):

- `folder.json`: 3 folders (`logos` /1, `users` /2, `meta-images` /3), all in Home.
- `file.json`: 43 files (7 SVG, 14 PNG, 19 JPEG, 3 WebP; 3.7 MB of originals), all
  `provider: local`, no alt text but one, no captions or focal points; 23 have formats
  (72 format files). File 35-37 have 150-character names (AI-generated image prompts).
- `assets.json`: the 115 files on disk in `refs/launchpad/strapi/public/uploads` (23 MB with
  formats), one per original and format, sizes checked: none missing.
- `media_links.json`: 113 field values mapped to our tables and row ids: `article.image_id` 11,
  `logo.image_id` 16, `product_image` 24 rows (20 products), `seo.meta_image_id` 24
  (`seo:<16 digits>` ids, chunk 04's), `person.image_id` 38; and 7 dropped link rows: logos
  1, 3, 5, 7, 9, 11, 13 have two links on a single media field. Strapi's REST answers the lowest
  file id (checked: `GET /api/logos?populate=image` gives Rocket Story the Instagram icon, file
  4, though its own logo PNG, file 27, is linked too). The export keeps Strapi's answer (Q9).
- Image blocks in `article.content` (English and French drafts and the French published row of
  one article): `rocket_4_55fae57ea4.png` (file 20) and `dashboard_106c0d6b4b.png` (file 16);
  the import adds their `id` by matching `url`.

## Our design

No bytes in Postgres (owner's design). Three parts; the bytes stay in `refs/` and are copied at
setup (Q9 answer: generated, not committed):

1. **Rows in the seed** (every profile): `tests/make_seed.py` writes `folder`, `file` (ids 1-43
   kept, `document_id`, `hash`, `ext`, `mime`, sizes, `provider` `contrapi`, `created_by_id` the
   seed's super admin `usr_tester`, `original_key` `<id>/seed<ext>`), `file_format` rows, the five
   `*_id` columns and `product_image` (stamped with its product's creator and locale).
   `python3 -I tests/make_seed.py media` prints only these rows, for a database that has the rest.
   Each file's public keys are Strapi's own names under our prefix: `key` = `<hash><ext>`, format
   keys `<format>_<hash><ext>`. `url` and `formats` stay NULL in the seed: the address depends on
   the profile's public bucket, so the import fills them.
2. **Files into the buckets** (once per database and bucket pair, re-runnable):
   `scripts/copy-launchpad-media.sh` copies the 115 files from
   `refs/launchpad/strapi/public/uploads` into the desktop's files folder
   (`~/Library/Caches/vantage-ui/files/launchpad-uploads/`); then the desktop action
   `import_media_seed` (Media Library › Files › "Import LaunchPad media", or MCP
   `actions.import_media_seed(#{})`; `allow: 'false'`, so only the desktop runs it) puts, for every
   seeded file row, the original and Strapi's format files into `public_file` under their keys and
   the original into `media_original`, skipping objects already there. Strapi's own format files
   are published as they are, so chunk 10 compares sizes and dimensions exactly. Run 2026-12-23
   into the test buckets: 158 objects for 43 files in about 40 s.
   For a hosted database: deployment.md "The demo files in production".
3. **Addresses**: `media_fill_addresses` (desktop only; `import_media_seed` calls it at the end):
   for each ready `file` with `url` NULL (every file with `force`) whose key exists in
   `public_file`, sets `url`, each size's `url` and Strapi's `formats`; then refreshes the image
   blocks of `article.content` from the file row (matched by `id`, else once by the old
   `/uploads/<name>` address's file name). With `force` it is the "rewrite stored addresses"
   one-off for a public address change (desktop: Media Library › Files › "Rewrite addresses").

Later uploads go through start/confirm and get our own sizes; the seed keeps Strapi's.

## Anti-patterns left behind

- Two files on a single media field (dropped, listed in `media_links.json` "dropped").
- Image blocks that copy a file object without its id (the import adds `id`).

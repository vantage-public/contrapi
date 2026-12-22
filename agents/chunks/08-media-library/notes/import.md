# Importing LaunchPad's media (one time, run by the coordinator)

## What Vantage already does

- `put_file` on an object-store table reads a file from the desktop's files folder (Project
  menu → Reveal Files Folder) and writes the object; on a binary column it reads only a run's
  temp files. A desktop action can run the same confirm/derive steps the web uses.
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

Two parts, so CI and every fresh local database get the rows without touching the bucket:

1. **Rows and served copies in the seed** (every profile): `make_seed.py` gains the media
   tables: `folder`, `file` (ids 1-43 kept, `document_id`, `hash`, `ext`, `url`, `formats` as
   exported; `provider` `contrapi`; `created_by_id` from 09's seed owner of the entries, or the
   seed admin), `file_variant` with the bytes **read from `refs/launchpad/strapi/public/uploads`**
   as `decode('<base64>','base64')` (23 MB of SQL; or `\copy` from a generated file), the five
   `*_id` columns and `product_image`. The seed serves Strapi's own format files as they are, so
   chunk 10's contract tests compare byte for byte. The seed's `.sql` with bytes is generated,
   not committed (`tests/seed_media.sql`, git-ignored; `make_seed.py --media` writes it), or
   committed if the user accepts 23 MB in git (Q9).
2. **Originals into the bucket** (once per bucket, by the coordinator): `action/import_media_originals.yaml`,
   desktop only (`allow:` desktop; `session.is_desktop()` check), reads `seed/assets.json`, and
   for each original `put_file` from the files folder (`launchpad-uploads/<hash><ext>`, copied
   there by the coordinator from refs/) to `media_original` key `<file id>/seed<ext>`, then
   patches `file.original_key`. Idempotent (`head` first). Run once for nonprod (local, ci share
   it) and once against prod with the prod profile; nothing else ever writes the seed to a
   bucket.

Later uploads go through start/confirm and get our own formats; the seed keeps Strapi's.

## Anti-patterns left behind

- Two files on a single media field (dropped, listed in `media_links.json` "dropped").
- Image blocks that copy a file object without its id (the import adds `id`).

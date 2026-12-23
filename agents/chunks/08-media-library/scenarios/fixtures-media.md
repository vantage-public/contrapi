# Fixture `media` (to write as `tests/fixtures/media.json` with the scenarios)

No bytes anywhere: the fixture holds rows only; every bucket step is stubbed
(upload-and-formats.md "Test seams"). Addresses use a made-up CDN base
`https://media.test/media`.

Rows (all `locale: null`, `provider: contrapi`, `created_at` 2026-01-10T09:00:00Z):

- `folder`: 1 `logos` (`path_id` 1, `/1`, parent null), 2 `users` (2, `/2`), 3 `meta-images`
  (3, `/3`), 4 `old` (4, `/1/4`, parent 1). `created_by_id` usr_editor0001.
- `file`:
  - 16 `dashboard.png`, Home, `image/png`, 1024×1024, `hash` `dashboard_106c0d6b4b`, `ext`
    `.png`, `key` `dashboard_106c0d6b4b.png`, `url`
    `https://media.test/media/dashboard_106c0d6b4b.png`, `original_key` `16/seed.png`, `state`
    ready, `formats` NULL, by Ed; no `file_format` rows.
  - 38 `LaunchPad.jpg`, folder 3, `image/jpeg`, 1920×967, `hash` `LaunchPad_9e8f3b2a11`, key and
    url likewise, ready, `formats` JSON for thumbnail/small/medium/large with full addresses,
    4 `file_format` rows, by Ed.
  - 8 `jane.jpeg`, folder 2, 150×150, `jane_0000000008`, ready, by Ed; no sizes.
  - 50 `unused.png`, folder 4, 300×200, `unused_0000000050`, ready, by Ann (usr_author0001); no
    sizes.
- `seo_t_01` (already in `components`, the SEO of global row 1): `meta_image_id` 38.

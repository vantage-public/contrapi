# Fixture `media` (to write as `tests/fixtures/media.json` with the scenarios)

Rows (all `locale: null`, `provider: contrapi`, `created_at` 2026-01-10T09:00:00Z):

- `folder`: 1 `logos` (`path_id` 1, `/1`, parent null), 2 `users` (2, `/2`), 3 `meta-images`
  (3, `/3`), 4 `old` (4, `/1/4`, parent 1). `created_by_id` usr_editor0001.
- `file`:
  - 16 `dashboard.png`, Home, `image/png`, 1024×1024, `hash` `dashboard_106c0d6b4b`, `ext`
    `.png`, `url` `/uploads/dashboard_106c0d6b4b.png`, `state` ready, formats NULL, by Ed;
    variant `dashboard_106c0d6b4b.png` (original, ready).
  - 38 `LaunchPad.jpg`, folder 3, `image/jpeg`, 1920×967, `hash` `LaunchPad_9e8f3b2a11`, ready,
    formats JSON for thumbnail/small/medium/large, by Ed; 5 variants (original + 4), ready.
  - 8 `jane.jpeg`, folder 2, 150×150, `jane_0000000008`, ready, by Ed; 1 variant.
  - 50 `unused.png`, folder 4, 300×200, `unused_0000000050`, ready, by Ann (usr_author0001);
    1 variant.
- `seo_t_01` (already in `components`, the SEO of global row 1): `meta_image_id` 38.
- Variant `content` cells: `{ "$binary": "<a few bytes>" }` (the tests never read the bytes).

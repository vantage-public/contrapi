# Storage: two buckets, and the address as data

**The owner's design (2026-12-22, binding), with the user's answers of the same day (Q17 B,
Q16, Q18 B, Q2):** a private bucket for uploads and originals, a public images bucket for what
pages show, the confirm action crossing from one to the other, and the file row holding the key
and the full address. GCS only, keyless (`auth: identity`) on every profile, one set of
datasource files, no MinIO. No bytes in Postgres, no media route, no `/uploads/` route.
Built 2026-12-23 (chunk 08 implementer).

## What Vantage already does

- A bucket as tables: `type: object-store`, one table per prefix, five object actions
  (`presign_put`, `head`, `move`, `put_file`, `save_to_file`), a row delete deletes the object
  (vantage-actions file-stores.md). Nothing to build.
- `public_url` on a table gives each row a `url` column (`public_url` + `/` + key);
  `cache_control` is written onto every object `put_file` or `move` puts in that table.
- "The address is data": the action that writes the final object reads its `url` and stores it
  in the app's row; pages, APIs and frontends use the row's text and never load the store.
- A tool's output into a bucket: `save_to_file` → the tool (a cmd table) → `put_file`.
- `auth: identity` on GCS: the developer's ADC on the desktop, the metadata server (Workload
  Identity) in the cloud. No keys anywhere.
- The bucket's own lifecycle rule expires `uploads/`; Vantage cleans nothing.

## Verified (Vantage 1.21.25 desktop, 2026-12-23, test buckets; `experiments/gcs-probe.md` for 22 Dec)

| check | result |
|---|---|
| `presign_put` with `auth: identity` and the developer's ADC | **signs**: it answers a GCS *resumable upload session* URL (`…/upload/storage/v1/b/<bucket>/o?uploadType=resumable&name=uploads/…&upload_id=…`) with headers `Content-Type`, `Content-Length`. No signBlob, so no Token Creator role is needed |
| a browser PUT to that link (from the admin's origin) | **the bytes land** (`head` finds them, size right), but the PUT's answer carries no `Access-Control-Allow-Origin`, so the browser reports a network error after sending every byte. Cause: GCS takes a resumable session's CORS from the `Origin` of the request that *started* the session, and Vantage starts it server-side without one (the bucket's CORS rule is used only for the preflight, which passes). Control: a session started with `Origin: <admin origin>` answers the browser normally. The web client treats "every byte sent" as sent and lets `confirm_upload` decide (it checks with `head`); FEEDBACK draft entry |
| `head` and `move` inside the private bucket | work; a repeated `move` is safe |
| `save_to_file` from `media_original`, the tool writes beside it, `put_file` into `public_file` (the other datasource) | works inside an action run. `put_file` takes a file the tool wrote *next to* the `save_to_file` copy (same run temp folder), so confirm downloads the original once for every size. From `run_data_script` the same `put_file` is refused ("outside the run's temp dir"): only action runs have a run temp folder |
| `url` from `public_url: ${profile.image_url}/media` | `https://storage.googleapis.com/contrapi-test-images-838c08/media/<key>` |
| `cache_control` on the stored object | `Cache-Control: public, max-age=31536000, immutable` and the `Content-Type` passed, on an anonymous GET; the private original answers 403 anonymously |
| a deleted public object | gone from the bucket (JSON API 404), but a GET of its address may still answer 200 for a while from Google's edge cache (the object was public with a one-year cache): expected (Q19) |
| a `media:` route over an object-store table | refused at load (22 Dec): the reason pages use the public bucket |

## The buckets

| role | prod | nonprod | local (test buckets, deleted once Terraform's exist) |
|---|---|---|---|
| private: uploads and originals | gs://contrapi-media-prod (exists) | gs://contrapi-media-nonprod (exists) | gs://contrapi-test-uploads-1a0ef6 (CORS PUT/OPTIONS from *, `uploads/` deleted after 1 day) |
| public: what pages show | the cloud's images bucket (`IMAGE_BUCKET`), behind its CDN (`IMAGE_URL`) | as prod, when a hosted nonprod runs (see infrastructure.md: public read is impossible in Non-Prod) | gs://contrapi-test-images-838c08 (allUsers read) |

Prefixes (each prefix is a table; no prefix starts with another):

| datasource | table | prefix | settings |
|---|---|---|---|
| `media` (private, `${profile.media_bucket_url}`) | `media_staged` | `uploads/` | lifecycle deletes after 1 day |
| `media` | `media_original` | `files/` | kept; never served |
| `media_public` (`${profile.image_bucket}`) | `public_file` | `media/` | `public_url: ${profile.image_url}/media`, `cache_control: "public, max-age=31536000, immutable"` |

Why `media/` and not Strapi's `uploads/`: every LaunchPad frontend rewrites an image block's
address whose **path** starts with `/uploads/` onto the Strapi host (serving-and-rest-shape.md).

The files as built: `datasource/media.yaml`, `datasource/media_public.yaml` (both
`auth: identity`, no keys), `datasource/media_tool.yaml` (the image tool). Pages, lists, the API's
entities and chunk 10 never read the bucket datasources; only the upload, confirm, replace,
delete and import actions do.

## Profiles and CI (Q17 answered: identity everywhere)

- `MEDIA_BUCKET_URL`, `IMAGE_BUCKET` (the bucket's `https://storage.googleapis.com/<bucket>`),
  `IMAGE_URL` (the public base, without `/media`) and `MAX_IMAGE` (MB) come from the profile's
  env file or the process environment. An unset one fails the project's connect, naming it.
- CI has no bucket access (Q11). Its job passes placeholder addresses that name no bucket
  (`.github/workflows/checks.yaml`); the server starts, every page, list and row write works, and
  only the bucket steps (upload, confirm, deleting stored objects, the import) would fail with the
  bucket's refusal. The probe (`tests/admin_probe.mjs`, mediaProbe) checks the media rows and the
  refusals that need no bucket.
- The earlier "two copies of the datasource files" option (A) and MinIO are gone.

## Tables on `contrapi` (Postgres; DDL in `tests/schema.sql`)

`file` (Strapi's `files` columns):

| column | type | notes |
|---|---|---|
| id | int, id, auto | Strapi's numeric id (the seed keeps 1-43) |
| document_id | string | 24 lowercase characters |
| name | string, title, searchable | |
| alternative_text, caption | string | |
| focal_point | string | JSON text or NULL (REST shape; editing it is postponed, Q8) |
| width, height | int | of the cleaned original |
| formats | string | JSON text in Strapi's shape with **full** addresses (serving-and-rest-shape.md) |
| hash | string | `<slug of name>_<16 hex>`, new for every upload and every replace |
| ext, mime | string | found from the bytes at confirm |
| size | decimal | KB, 2 decimals (Strapi's unit), of the cleaned original |
| size_bytes | bytes | the same in bytes |
| key | string | the cleaned original's key in `public_file` (`<hash><ext>`) |
| url | string | its full public address, copied from `public_file`'s `url` at confirm |
| original_key | string | the uploaded original in `media_original` (`<file id>/<token><ext>`) |
| staged_key | string | the `uploads/` key awaited; NULL once confirmed |
| pending | string | the upload token awaited; NULL once confirmed |
| state | string, enum `pending, ready, failed` | |
| error | string | why confirm failed, in words for the person |
| preview_url | string | NULL |
| provider | string | `contrapi` |
| folder_id | int → `folder` | NULL = Home |
| locale | string | always NULL: the datasource rule's key (access.md) |
| created_at, updated_at, published_at, created_by_id, updated_by_id | | as the content tables |

The address columns (`hash`, `key`, `url`, `formats`, `original_key`, `staged_key`, `pending`,
and the facts found from the bytes: `state`, `width`, `height`, `mime`, `ext`, `size`,
`size_bytes`) are written only by the media actions: the table's rule on `url`
(`table/file.yaml`, `before_save` refuses a change: `The address of a file is set by its
upload`) with exceptions for `start_upload`, `confirm_upload` and `media_fill_addresses`, as
article's `publishing` rule does; the API entity `files` has `writable: [name,
alternative_text, caption, folder_id]`. `pending` holds `<token>` for a new upload and
`<token>:<size>` for a replace (the row's `size_bytes` stays the current file's until confirm).
Computed columns for the library: `kind` (Strapi's four kinds, SQL CASE), `use_count` and
`is_used` (over the view `file_usage_flat`), `folder_key` (0 for Home: a client's `where` can't
match NULL), `search_text` (name and alt text).

`file_format` (one row per size made; it replaces the earlier `file_variant`, without bytes):
`id` string (`<file id>:<format>`), `file_id` int → `file`, `format` enum `thumbnail, small,
medium, large`, `key`, `url`, `width`, `height`, `size_bytes`, `mime`. It lets delete and replace
find every public object without parsing `formats`; `formats` stays the REST/web read.

`folder` and the media field columns: unchanged (folders.md, media-fields.md).

## Keys and addresses

- Private: staged `uploads/<file id>/<token><ext>`, kept `files/<file id>/<token><ext>`
  (`token` = 24 random characters, new per upload). `move` keeps the key.
- Public: `media/<hash><ext>` for the cleaned original and `media/<format>_<hash><ext>` per
  size, Strapi's own naming, with a 16-hex random part (Strapi has 10) so a key never repeats.
  A replace makes a new `hash`, so new keys and new addresses; the old objects are deleted once
  the row points at the new ones.
- Before writing, confirm checks with `head` that the key is free (a repeat is refused rather
  than overwritten: an address always names the same bytes, so the year-long cache is safe).
- The row stores the full address. When the CDN host changes, a one-off action rewrites `url`
  and `formats` (file-stores.md, "The address is data"); each profile's database holds its own
  addresses (the test bucket locally, the CDN in production): `media_fill_addresses` with
  `force` is that action.

## Anti-patterns left behind

- Strapi stores the folder twice and the media links in one polymorphic table with no foreign
  key (folders.md, media-fields.md).
- Strapi's formats can be bigger than the original (`large_rocket-4.png` 2.1 MB vs 0.56 MB):
  ours skips such a size (Q3 answered).
- Serving the uploader's bytes as they came (SVG scripts, EXIF positions): only the cleaned copy
  is public (rasters re-encoded; SVGs cleaned by `scripts/media-svg.py`, never ImageMagick; the
  bucket being public, this is the protection on its own address: upload-and-formats.md
  "Untrusted files"); the upload stays private.
- Images handed to ImageMagick by guess: ours names the coder from the magic bytes, allows six
  raster types only, and runs under a restrictive `policy.xml`.
- A replaced file keeping its address (stale caches): ours changes address.

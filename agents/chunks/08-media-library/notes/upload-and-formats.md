# Upload, confirm and formats

## What Vantage already does

- Uploads by link: `presign_put` on the staging table, one PUT from the browser, `head` to check
  what arrived, `move` into the kept prefix (vantage-actions file-stores.md, "The lifecycle of an
  upload"). The bucket's lifecycle rule expires abandoned uploads; nothing cleans up for us.
- A tool's output into a bucket: `save_to_file` → a cmd table runs the tool → `put_file` into
  the target table, which writes the table's `cache_control` onto the object (file-stores.md,
  the thumbnail example). `move` works only inside one datasource (bucket), so crossing from the
  private to the public bucket is always `save_to_file` then `put_file`.
- `public_url` gives each row of the public table a `url`; the action stores it in the app's row
  ("The address is data").
- Upload progress in the browser: an `XMLHttpRequest` PUT reports progress (files.md).
- `fail("…")` reaches the web client whole.

There is **no image function in Rhai** (no resize, no dimensions): every image step is the
ImageMagick tool through a cmd table. There is **no background worker** (the owner's decision),
so the sizes are made **inside the confirm action**, while the uploader waits; a 1920×967 JPEG
takes well under a second locally (five `magick` runs), plus one download of the original per
output and one upload per output (below).

## What Strapi does

- `POST /upload` (multipart, `files`, `fileInfo` with name, alternativeText, caption, folder):
  `upload.ts:upload` → `enhanceAndValidateFile`: name must have no null characters; `mime` from
  the bytes when detected (`mime-validation.ts`), else the browser's; `hash` =
  `generateFileName(name)` = slug with `_` + `_` + 10 random hex; a faulty image is refused
  ("File is not a valid image"); `optimize` re-encodes jpeg/png/webp/tiff/avif at quality 80
  (`sizeOptimization`, on) and rotates by EXIF only if `autoOrientation` (off in LaunchPad),
  keeping the original when the re-encode is bigger.
- `uploadFileAndPersist`: size limit (`sizeLimit`, 1 GB default); for images: width and height,
  then `generateThumbnail` (fit inside 245×156, only when larger) and, with
  `responsiveDimensions` (on), `large` 1000, `medium` 750, `small` 500 (fit inside a square,
  only when the image is larger than the breakpoint); each format is a file
  `<format>_<hash><ext>` with `{ext,url,hash,mime,name,path,size,width,height,sizeInBytes}` in
  `formats`. SVG is an "image" (dimensions read) but never resized.
- Several files upload concurrently (`concurrentUploadSize`); a failure rolls back the files of
  that request.
- The admin shows a progress dialog per file with cancel and retry, "Upload successful!", or
  "{successCount} uploaded, {errorCount} failed".

## Our design

The path of one upload (storage.md for the buckets, tables and keys):

```
browser ──PUT──▶ private uploads/<id>/<token>.<ext>        (presign_put link from start_upload)
confirm_upload:
  head (size) ─▶ move ─▶ private files/<id>/<token>.<ext>  (the original, kept, never served)
  save_to_file ─▶ tool identifies the bytes (type, width, height)
  save_to_file ×N ─▶ tool writes the cleaned original and each size into those paths
  put_file ×(N) ─▶ public media/<hash>.<ext>, media/<format>_<hash>.<ext>  (cache: 1 year, immutable)
  row: key, url (full address), formats (full addresses), state ready
```

### Actions (`kind: script`, all on the `admin` API's `actions:`)

`start_upload` (label "Upload"): params `name`, `content_type`, `size` (bytes), `folder_id`
(optional), `replace_of` (optional file id, library-screens.md "Replace").

1. Refuse: `size <= 0` → `The file is empty`; `size > MAX_IMAGE` MB (`app.media_max_mb`; Q2:
   20 by default, at most 100, the object store's limit for one PUT) → `<name> is larger than 20 MB`; a name with `/`, `\`
   or a control character → `File name contains invalid characters`; a `folder_id` that
   doesn't exist → `This folder no longer exists`. The browser's `content_type` is only a hint.
2. Without `replace_of`: insert `file` with `state: pending`, `name`, `folder_id`, `mime` = the
   hint, `size_bytes`, a fresh `document_id`, `ext` from the name (else the hint), `pending` =
   `random_string(24)`. With `replace_of`: the row must be `ready` and writable by the caller;
   only `pending` and `staged_key` change (it keeps serving its current address meanwhile).
3. `staged_key` = `<file id>/<token><ext>`; `actions.media_sign_upload(…)` →
   `table("media_staged").action("presign_put", #{ key, content_type, size, expires: 900 })`.
4. Return `#{ id, key, url, headers }` (`returns:` typed).

`confirm_upload` (label "Confirm upload"): param `key`. Order: drop what the row doesn't expect,
check, keep the original, make and publish the copies, then write the row.

1. Parse `<id>/<token><ext>`; the row is gone or `pending != token` → delete the staged object
   if present, return `#{ state: "dropped" }`.
2. `media_check_upload`: `head` of the staged key; missing → if `media_original` has the key, an
   earlier confirm moved it: go on from step 4; else `#{ state: "pending" }`. Size differs from
   the row's `size_bytes` → delete it, row `failed`, error `The upload didn't arrive whole; try
   again`.
3. `media_keep_original`: `move` to `media_original` under the same key (same bucket).
4. `media_identify`: `save_to_file` from `media_original`, the tool answers `#{ kind, mime,
   width, height, frames }` from the bytes (`magick identify` for images, `file --mime-type -b`
   for the rest).
5. Allowed kinds: `image` (jpeg, png, webp, gif, avif, tiff, svg), `video` (mp4, webm,
   quicktime), `audio` (mpeg, ogg, wav, aac), `file` (pdf, plain text, csv, zip, office
   formats). Anything else, or an image the tool can't read → row `failed`, error
   `This file isn't a valid image` / `This type of file isn't accepted`, the kept original
   deleted. A type that contradicts the extension keeps the found type and corrects `ext`.
6. The plan (`lib/media.rhai` `format_plan(kind, mime, width, height, app.media_formats)`, pure
   Rhai): a new `hash` = slug of the name + `_` + 16 random hex; the public keys
   `<hash><ext>` and `<format>_<hash><ext>` for each size the image is larger than
   (thumbnail 245×156, large 1000, medium 750, small 500, fit inside, never enlarged).
   `media_key_free` (`head` on `public_file` for each key): one that exists → pick a new hash
   (a key never repeats, never overwritten); after three tries →
   `Couldn't find a free address for this file`.
7. `media_derive(file_id, plan)`: for each output, `save_to_file` the original again (the path
   the tool writes over; the documented way to get a path inside the run's temp folder; the
   owner accepts the extra download), run `media_render` with the output's spec, then
   `table("public_file").action("put_file", #{ key, path, content_type: <found mime> })`.
   Answers the size and dimensions of each output.
   - raster image, original: auto-orient, strip metadata, same format, quality 80, or the
     upload's own JPEG/WebP quality when that is lower (built 2026-12-23: re-encoding a
     quality-50 JPEG at 80, or at 100 as first specced, only made it bigger; the uploaded bytes
     are never published as they came, so their metadata never is);
   - built: every size is written beside the one downloaded original in the run's temp folder
     (one `save_to_file` per confirm, not one per output);
   - raster image, sizes: same steps resized; a size that comes out **bigger than the cleaned
     original is dropped** (Q3 answer);
   - animated GIF or WebP: every frame (`-coalesce`, resize, `-layers optimize`), as Strapi;
   - SVG: kept as the vector it is (Q12 answer), copied unchanged with `image/svg+xml`; the CDN
     adds the sandbox headers (infrastructure.md "Response headers"); no sizes;
   - video, audio, file: the bytes copied unchanged, typed with the mime **found**, never the
     browser's; no sizes.
8. Write the row (one `atomic` block after all puts): `file` `state: ready`, `pending`,
   `staged_key` cleared, `original_key`, `hash`, `mime`, `ext`, `width`, `height`, `size` (KB, 2
   decimals), `size_bytes`, `key`, `url` = `public_file`'s `url` for the key (`table
   ("public_file").get(key).url`, the full CDN address), `formats` (JSON text, Strapi's shape
   with full addresses), `updated_at`; the `file_format` rows replaced. For a replace, after the
   row is written: delete the old public objects (`public_file` row deletes of the old keys)
   and the old original (`media_forget_original`). A failure there leaves extra objects, never
   a row pointing at nothing (file-stores.md's rule: the row is the truth).
9. Return `#{ state, id, url, formats }`.

If a put fails halfway, the row stays as it was (pending, or the old version for a replace)
with `error` set, and the objects already put are orphans under fresh keys (never referenced,
harmless; a later cleanup can list `public_file` keys no row names). A second confirm starts
again from step 4 with a new hash.

The browser calls `confirm_upload` right after its PUT. There is no polling workflow (no
background worker): an upload whose browser closed between PUT and confirm stays `pending`;
the library shows it as "Upload interrupted" with Upload again and Delete, and its staged object
expires after a day by the bucket's rule.

### The tool (`datasource/media_tool.yaml`, `scripts/media-tool`)

```yaml
type: cmd
description: ImageMagick and file(1) for the Media Library (identify, render)
command: ./scripts/media-tool
```

Two cmd tables: `media_probe` (`where("input", p)` → one row: `kind`, `mime`, `width`,
`height`, `frames`) and `media_render` (`where("input", p).where("output", o).where("spec",
"thumbnail")` → one row `width`, `height`, `bytes`). `scripts/media-tool` refuses any path not
under a run's temp folder (`/vantage-run-` in the path, no `..`), and calls `magick` (IM 7) or
`convert`/`identify` (IM 6, the Debian image) with fixed arguments per spec, never a value from
the script as an option.

Local desktop: Homebrew `magick` on `PATH` (installed). Colima shares only `$HOME`, so a
composer service would need the `docker cp` dance from files.md: not worth it while `magick`
is local. The server image: `apt-get install -y --no-install-recommends imagemagick file` in
the Dockerfile's server stage (Debian bookworm, user `vantage`; switch to root for the install).

### Test seams (binding names)

Scenario tests run on in-memory copies and can't reach a bucket or the tool (the verification
skill documents no object-store support in tests; `presign_put` fails there). Every outside step
is a small `kind: script` action the scenarios stub; the logic stays in `start_upload` /
`confirm_upload`, which run for real:

| action | real body | stub in scenarios answers |
|---|---|---|
| `media_sign_upload(key, content_type, size)` | `presign_put` on `media_staged` | `#{ url: "https://example.test/put", method: "PUT", headers: #{} }` |
| `media_check_upload(key)` | `head` on `media_staged`, else on `media_original` | `#{ where: "staged" \| "kept" \| "none", size }` |
| `media_keep_original(key)` | `move` to `media_original` (no-op when kept) | `#{ size }` |
| `media_identify(key)` | `save_to_file` + `media_probe` | `#{ kind, mime, width, height }` |
| `media_key_free(keys)` | `head` on `public_file` for each key | `#{ taken: [] }` |
| `media_derive(file_id, plan)` | per output: `save_to_file`, `media_render`, `put_file` into `public_file` | `#{ outputs: [#{ format, key, url, width, height, bytes }] }` |
| `media_forget(keys, original_key)` | deletes `public_file` objects and the `media_original` object | `#{ ok: true }` |

The plan, every row write and every refusal are checked by the scenarios.

### From a URL (postponed, Q6 answer)

Strapi fetches each URL on the server, refusing loopback, link-local and private addresses, 60 s
per URL, size-limited. Vantage has no fetch-bytes-to-a-file step: an `http_request` action
returns no body to a script. When it comes back: (a) the browser fetches the URL and uploads the
bytes like a picked file, (b) a guarded `fetch` spec in `media-tool`.

## Anti-patterns left behind

- Trusting the browser's type (Strapi uses it when detection fails). Ours: the bytes decide, and
  the public object is typed with what was found.
- Location data in published photos (Strapi strips nothing unless it re-encodes, and keeps EXIF
  orientation off by default so phone photos show sideways). Ours: always oriented and stripped.
- Sizes bigger than the file they stand in for: dropped.
- The uploaded bytes themselves public: ours keeps them private and publishes our copy.

## Scenarios

`scenarios/media.yaml`: `upload-jpeg` (a 1920×967 JPEG → original + 4 sizes, full addresses in
`url` and `formats`), `confirm-twice`, `confirm-small-image` (150×150: original only),
`confirm-pdf` (no sizes), `upload-not-an-image`, `upload-arrived-short`,
`confirm-drops-unexpected`, `size-bigger-than-original-dropped`, `upload-refusals`, `replace`.

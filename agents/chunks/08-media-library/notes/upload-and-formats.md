# Upload, confirm and formats

## What Vantage already does

- Uploads by link: `presign_put` on the staging table, one PUT from the browser, `head` to check
  what arrived, `move` into the kept prefix (vantage-actions file-stores.md, "The lifecycle of an
  upload"). The bucket's lifecycle rule expires abandoned uploads; nothing cleans up for us.
- Running a tool on a file: a `cmd` datasource locks one program; a cmd table turns "run it on
  these files" into a read; `save_to_file` gives the input, `put_file` stores the output
  (files.md, "Thumbnails with ImageMagick"). Locally the program runs from `PATH` (Homebrew
  `magick` is installed) or in a composer service; on the server from `PATH`, so the image
  installs it.
- Upload progress in the browser: an `XMLHttpRequest` PUT reports progress (files.md).
- `fail("…")` reaches the web client whole.

There is **no image function in Rhai** (no resize, no dimensions): every image step is the
ImageMagick tool through a cmd table. There is **no background worker** (the user's decision),
so the formats are made **inside the confirm action**, while the uploader waits; a 1920×967 JPEG
takes well under a second locally (five `magick` runs).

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

### Actions (`kind: script`, all on the `admin` API's `actions:`)

`start_upload` (label "Upload"): params `name`, `content_type`, `size` (bytes), `folder_id`
(optional), `replace_of` (optional file id, library-screens.md "Replace").

1. Refuse: `size <= 0` → `The file is empty`; `size > app.media_max_bytes` (20 MB, Q2) →
   `<name> is larger than 20 MB`; a name with `/`, `\` or a control character → `File name
   contains invalid characters`; a `folder_id` that doesn't exist → `This folder no longer
   exists`. The browser's `content_type` is only a hint (checked at confirm).
2. Without `replace_of`: insert `file` with `state: pending`, `name`, `folder_id`, `mime` = the
   hint, `size_bytes`, a fresh `document_id`, `hash` = `content::media_hash(name)`, `ext` from
   the name (else from the hint), `pending` = `random_string(24)`. With `replace_of`: the row
   must be `ready` and writable by the caller; only `pending`, `staged_key` change on it.
3. `staged_key` = `<file id>/<token><ext>`; `table("media_staged").action("presign_put", #{ key,
   content_type, size, expires: 900 })`.
4. Return `#{ id, key, url, headers }` (`returns:` typed).

`confirm_upload` (label "Confirm upload"): param `key`. Order as file-stores.md: drop what the
row doesn't expect, check with `head`, `move`, then derive, then write the row.

1. Parse `<id>/<token><ext>`; the row is gone or `pending != token` → delete the staged object
   if present, return `#{ state: "dropped" }`.
2. `head` of the staged key (`media_check_upload`): missing → if `media_original` has it, an
   earlier confirm moved it: go on from step 4; else `#{ state: "pending" }`. Size differs from the row's `size_bytes` →
   delete it, row `failed`, error `The upload didn't arrive whole; try again`.
3. `move` to `media_original` under the same key (kept, never served).
4. `save_to_file` the original; read `table("media_probe").where("input", path).first()`: the
   tool's answer `#{ kind, mime, width, height, frames }` from the bytes (`magick identify` for
   images, `file --mime-type -b` for the rest).
5. Allowed kinds: `image` (jpeg, png, webp, gif, avif, tiff, svg), `video` (mp4, webm,
   quicktime), `audio` (mpeg, ogg, wav, aac), `file` (pdf, plain text, csv, zip, office
   formats). Anything else, or an image the tool can't read → row `failed`, error
   `This file isn't a valid image` / `This type of file isn't accepted`, original object
   deleted. A type that contradicts the extension (a PNG named `.jpg`) keeps the found type and
   corrects `ext`.
6. Derive (`media_render` cmd table, one read per output):
   - raster image: `original` = auto-orient, strip metadata, same format, quality 80, kept only
     if not bigger than the upload's bytes (else the stripped, oriented copy at quality 100);
     then each of `app.media_formats` (`thumbnail 245x156`, `large 1000`, `medium 750`,
     `small 500`) when the original is larger in either side: fit inside, `>` (never enlarge),
     same format, quality 80 (Q3 for "skip a format bigger than the original" and WebP);
   - animated GIF or WebP: Strapi resizes every frame (`animated: true`); ours does the same
     (`-coalesce` before the resize, `-layers optimize` after);
   - SVG: Q12 (serve as is in a sandbox, or rasterise);
   - video, audio, file: `original` = the bytes as uploaded (no tool can re-encode them here);
     the media route types them from the bytes and sandboxes them.
7. For each output: insert `file_variant` (`state: pending`, id `<format>_<hash><ext>` or
   `<hash><ext>`), `put_file` its bytes into `content`, patch `ready`. A failure here leaves the
   row `pending` with an `error`; a second confirm starts again from step 4 and replaces the
   variants (delete the old variant rows first).
8. Patch `file`: `state: ready`, `pending: ()`, `staged_key: ()`, `original_key`, `mime`,
   `ext`, `width`, `height`, `size` (KB of the served original, 2 decimals), `size_bytes`,
   `formats` (JSON text, serving-and-rest-shape.md), `url: /uploads/<hash><ext>`, `updated_at`. For a
   replace: also the new `hash`, then delete the old variants and the old `media_original`
   object (library-screens.md).
9. Return `#{ state, id, url, formats }`.

The browser calls `confirm_upload` right after its PUT. There is no polling workflow (no
background worker): an upload whose browser closed between PUT and confirm stays `pending`;
the library shows it as "Upload interrupted" with Retry (start again) and Delete, and its staged
object expires after a day. A row `pending` for more than a day is offered to its uploader and
to editors for deletion only.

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
the script as an option. Outputs: a second `save_to_file` copy per output path (the documented
way to get a path inside the run's temp folder); the implementer checks first whether the tool
may write a new file name beside the input instead (one copy instead of five).

Local desktop: Homebrew `magick` on `PATH` (installed). Colima shares only `$HOME`, so a
composer service would need the `docker cp` dance from files.md: not worth it while `magick`
is local. The server image: `apt-get install -y --no-install-recommends imagemagick file` in
the Dockerfile's server stage (Debian bookworm, user `vantage`; switch to root for the install).
Scenario tests can't run the tool: `media_probe`/`media_render` reads go in two small actions
(`media_identify`, `media_derive`) that the scenarios stub.

### Test seams (binding names)

Scenario tests run on in-memory copies and can't reach the bucket or the tool (the
verification skill documents no object-store support in tests; `presign_put` fails there).
Every outside step is a small `kind: script` action that the scenarios stub, and the logic that
decides stays in `start_upload` / `confirm_upload`, which run for real:

| action | real body | stub in scenarios answers |
|---|---|---|
| `media_sign_upload(key, content_type, size)` | `presign_put` on `media_staged` | `#{ url: "https://example.test/put", method: "PUT", headers: #{} }` |
| `media_check_upload(key)` | `head` on `media_staged`, else on `media_original` | `#{ where: "staged" \| "kept" \| "none", size }` |
| `media_keep_original(key)` | `move` to `media_original` (no-op when kept) | `#{ size }` |
| `media_identify(key)` | `save_to_file` + `media_probe` | `#{ kind, mime, width, height }` |
| `media_derive(file_id, plan)` | `save_to_file`, `media_render` per output, `put_file` into each `file_variant` row of the plan | `#{ outputs: [#{ format, width, height, bytes }] }` |
| `media_forget_original(key)` | delete the `media_original` object | `#{ ok: true }` |

`confirm_upload` computes the plan (which formats, their sizes: pure Rhai over the identified
width and height, in `lib/media.rhai` `format_plan(width, height, formats)`), inserts the
`file_variant` rows, calls `media_derive`, then marks the variants `ready` and writes `formats`
from what derive answered. So the scenarios check every row confirm writes and every refusal.

### From a URL (postponed, Q6)

Strapi fetches each URL on the server, refusing loopback, link-local and private addresses, 60 s
per URL, size-limited. Vantage has no fetch-bytes-to-a-file step: an `http_request` action
returns no body to a script. Options for Q6: (a) the browser fetches the URL and uploads the
bytes like a picked file (works only when the other site allows CORS; a clear message
otherwise), (b) the `media-tool` script gains a `fetch` spec with the same guards as Strapi
(https only, public addresses, 60 s, size cap), writing into the run's temp folder, then the
normal confirm path, (c) leave it out. Recommendation: (a) now, (b) if the users need it.

## Anti-patterns left behind

- Trusting the browser's type for anything (Strapi uses it when detection fails). Ours: the
  bytes decide.
- Location data in published photos (Strapi strips nothing unless it re-encodes, and keeps EXIF
  orientation off by default so phone photos show sideways). Ours: always oriented and stripped.
- `formats` bigger than the file they stand in for (Q3).

## Scenarios

`scenarios/media.yaml`: `upload-start-refuses-empty`, `upload-too-large`,
`confirm-formats` (a 1920×967 JPEG → original + 4 formats with Strapi's sizes; the stubbed
tool answers the dimensions), `confirm-small-image-no-formats` (150×150: original only),
`confirm-drops-unexpected`, `confirm-twice`, `upload-not-an-image`, `confirm-pdf` (no formats).

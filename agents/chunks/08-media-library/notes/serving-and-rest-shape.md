# Serving files, and the media shape chunk 10 answers

## What Vantage already does

- `media:` routes on an API: the URL is the route plus the row id, `public` or `signed_in`,
  the table's rules decide per request, typed from the bytes (PNG, JPEG, WebP, GIF, MP4/MOV,
  WebM, PDF inline; anything else, SVG included, as a download typed by `content_type`),
  `nosniff`, `CSP: sandbox`, `Cache-Control` from `cache`, `ETag`, `Range`. `vantage.gen.ts`
  exports the routes as `media`. Nothing to build.
- Media requests count against the API's `rate_limit`: `burst` must cover a page of thumbnails.

## What Strapi does

The local provider writes files to `public/uploads/` and `strapi::public` serves them to anyone
at `/uploads/<hash><ext>` (and each format at `/uploads/<format>_<hash><ext>`). The REST API and
the admin both answer `url: "/uploads/…"`; LaunchPad's frontends prefix the Strapi address
(`strapiImage()` in Next). There is no access check on a file: anyone with the name gets it.

## Our design

One public route on the `admin` API, at Strapi's own path, so every stored `url` is exactly
Strapi's:

```yaml
# api/admin.yaml
media:
  /uploads/:
    table: public_upload        # media_public datasource, ready variants only (storage.md)
    column: content
    content_type: mime
    access: public
    cache: 31536000             # a variant id never changes bytes (a replace makes a new hash)
```

- `/uploads/logo_6a13c79c4b.png`, `/uploads/thumbnail_logo_6a13c79c4b.png`: the row id is the
  URL tail. The implementer checks first that an id with a dot and underscores is accepted as
  the route's tail (the docs show UUIDs); if not, the id drops the extension
  (`logo_6a13c79c4b`) and `url` becomes `/uploads/<hash>`, a difference chunk 10 notes.
- Public like Strapi: files are not secret once uploaded (Q13 asks whether files only used by
  unpublished entries should wait; recommendation: no, as Strapi).
- `rate_limit` on the admin API: `burst` ≥ 120 (the library's first page shows up to 60
  thumbnails, the picker as many).
- The web admin uses `media.uploads + variant id`; the variant ids it needs come with the file
  row (`formats` JSON and `hash`/`ext`), so no extra read.
- Download: `<a href="/uploads/<hash><ext>" download="<name>">`; JPEG/PNG/PDF open inline
  otherwise. Copy link: the absolute address `origin + url`.
- SVG: served as a download-typed answer (`content_type: image/svg+xml` with
  `Content-Disposition: attachment`); an `<img>` ignores the disposition and draws it, a direct
  visit downloads it, and the sandbox CSP stops scripts either way. The implementer checks the
  `<img>` case with the 7 seed SVG icons first (Q12).

### Chunk 10 (REST, its own port, no `media:`)

`GET /uploads/{file}` (`strapi_media`, 10's overview.md) answers `302` to
`${profile.media_public_base}/uploads/{file}` (the admin API's public address), with no read:
the media route itself answers 404 for an unknown name. LaunchPad frontends keep `url:
"/uploads/…"` and their Strapi base URL, so nothing changes for them; `next/image` follows the
redirect (check in 10's switch test; else 10 answers absolute URLs, an allowed difference).

### The Strapi file object (what 10's `strapi::media(row)` builds)

From a `file` row, no other read (`formats` is stored JSON text in Strapi's shape):

```json
{ "id": 38, "documentId": "vaipw3ju1syr4fjte2vstyry", "name": "LaunchPad.jpg",
  "alternativeText": null, "caption": null, "focalPoint": null,
  "width": 1920, "height": 967,
  "formats": { "thumbnail": { "ext": ".jpg", "url": "/uploads/thumbnail_LaunchPad_….jpg",
      "hash": "thumbnail_LaunchPad_…", "mime": "image/jpeg", "name": "thumbnail_LaunchPad.jpg",
      "path": null, "size": 5.71, "width": 245, "height": 123, "sizeInBytes": 5713 },
    "small": { … }, "medium": { … }, "large": { … } },
  "hash": "LaunchPad_…", "ext": ".jpg", "mime": "image/jpeg", "size": 38.91,
  "url": "/uploads/LaunchPad_….jpg", "previewUrl": null, "provider": "local",
  "provider_metadata": null, "createdAt": "…Z", "updatedAt": "…Z", "publishedAt": "…Z" }
```

- `provider`: Strapi answers `"local"`; ours stores `contrapi`. 10 answers `"local"` for
  contract parity unless the user prefers ours (10's allowed-differences list).
- `size` in KB with 2 decimals, `sizeInBytes` only inside formats (Strapi's quirk, kept).
- `formats` keys in Strapi's insertion order don't matter (JSON maps; 10 already allows it).
- Multiple media (`product.images`): an array ordered by `product_image.position`. Every seed
  product has images, so what Strapi answers for an empty one (`null` or `[]`) is unchecked:
  10 adds a golden file with a product whose images were removed.
- Single media not set: `null` (10 then no longer needs its placeholder, response-shape.md
  "Media before chunk 08").
- populate: media attributes come from 08's catalogue `content::media_fields(t)` (media-fields.md):
  `#{ name, column | link_table, multiple, allowed, required }`, replacing the "short list" in
  10's response-shape.md `attributes(t)`.
- Reads: one `file` read by id `IN (…)` per request for all media of the page (10's
  populate-and-performance.md row "media (08)").
- `GET /api/upload/files` and `/api/upload/folders` (Strapi's content-API upload routes): not
  used by LaunchPad; not in 10's scope unless the user adds it.

## Anti-patterns left behind

- A replaced file keeps its URL (Strapi keeps `hash`), so browsers and CDNs keep showing the
  old picture until their cache runs out. Ours: a new hash, a new URL, `cache` of a year.

## How it is checked

- Media route: `curl -i <admin>/uploads/<variant id>` 200 with the type, 404 for a `pending`
  variant and an unknown id, no cookie needed (the API's testing.md); a check in the
  pipeline's probe.
- REST shape: chunk 10's contract tests drop their `"<media>"` mask once 08 lands.

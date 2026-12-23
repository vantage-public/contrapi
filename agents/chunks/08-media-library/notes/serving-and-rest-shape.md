# Serving files, the four LaunchPad frontends, and the media shape chunk 10 answers

## What Vantage already does

- "The address is data" (file-stores.md): the file row holds the full public address, copied
  from the public table's `url` when the object was written. Pages, entities, the web app and
  chunk 10 send that text and never load a bucket. Nothing to build.
- `cache_control` on the public table: every object is written `public, max-age=31536000,
  immutable`; an address never changes its bytes (a new upload or replace gets a new key).
- Not used (owner's decision): `media:` routes, binary columns, `get_url`, any `/uploads/` route
  on the app.

## What Strapi does

The local provider writes files to `public/uploads/`; `strapi::public` serves them to anyone at
`/uploads/<hash><ext>` and `/uploads/<format>_<hash><ext>`. The REST API answers `url:
"/uploads/…"` (relative); frontends prefix the Strapi address. With a cloud provider (S3, GCS)
Strapi stores and answers **full** addresses (`https://…`), so full addresses are a normal Strapi
answer that the frontends already handle.

## Who gets a file

Everything in the public bucket is public through the CDN, as in Strapi (Q13 answer: every
file, drafts' files included). The uploaded original stays private. Pages in the web admin use
the same addresses (thumbnails = `formats.thumbnail.url`).

## The four LaunchPad frontends (checked in `refs/launchpad`, 2026-12-22)

| frontend | field media (`image.url`, `images[]`, `metaImage`) | image blocks in `article.content` | needs |
|---|---|---|---|
| Next (`lib/strapi/strapiImage.ts`) | a URL not starting with `/` is used as is | `lib/utils.ts normalizeStrapiMediaUrl`: **any** URL whose path starts with `/uploads/` is rebuilt as `API_URL + path`, a full `https://cdn/…/uploads/x` included | `next/image` optimises in production: `next.config.mjs` `images.remotePatterns` must allow the CDN host. Today's entries: `localhost:1337 /uploads/**`, `https://${IMAGE_HOSTNAME} /uploads/**`, `*.strapiapp.com`. With public paths under `/media/`: **one added pattern** (`{ protocol: 'https', hostname: process.env.IMAGE_HOSTNAME, pathname: '/media/**' }`, or the existing one's pathname changed). Development is `unoptimized`, so the test bucket's `https://storage.googleapis.com/<bucket>/media/…` addresses just work (checked 2026-12-23 against refs/launchpad/next: their path starts with the bucket name, so `normalizeStrapiMediaUrl` leaves them alone; a production build needs a `storage.googleapis.com` or CDN-host pattern with that pathname) |
| TanStack (`src/lib/strapi/strapi-image.ts`, `src/lib/utils.ts`) | as Next (as is) | same `/uploads/` rewrite as Next | nothing (plain images, no allow-list) |
| Astro (`src/lib/media.ts`) | `strapiMedia`: `http…` and `//…` as is | `normalizeStrapiMediaUrl`: same `/uploads/` rewrite | nothing (deliberately plain `<img>`, no Astro image service) |
| Nuxt (`shared/lib/media.ts`, `StrapiMedia.vue`) | `strapiMedia`: `http…` as is | `BlocksNode.vue` → `normalizeStrapiMediaUrl`: same rewrite | nothing (deliberately plain `<img>`, not `<NuxtImg>`) |

Consequences:

- Full addresses work in all four for media fields. Only Next needs a config change, and only
  for production image optimisation.
- **The public path must not start with `/uploads/`**, or every image block in all four frontends
  is sent to the API host (where, with no `/uploads/` route, it 404s). Hence the public prefix
  `media/` (storage.md) and CDN addresses `https://<cdn host>/media/<hash><ext>`. The
  alternative (keep `uploads/` so Next needs only `IMAGE_HOSTNAME`, and have chunk 10 answer
  `GET /uploads/{file}` with a 302 to the CDN for the blocks) needs an `/uploads/` route; the owner
  ruled it out for the app, and it is Q16 for chunk 10's REST API.
- Directly on the bucket without the CDN (the local test bucket), addresses are
  `https://storage.googleapis.com/<bucket>/media/…`:
  the path starts with the bucket name, so no frontend rewrites them either.
- Draft mode's stega markers: the frontends strip them from URLs; nothing for us.

## SVG and other active types: the response headers

- `put_file` writes only `content_type` (we pass the type found from the bytes) and the table's
  `cache_control` onto the object. It can't set `Content-Security-Policy`,
  `X-Content-Type-Options` or `Content-Disposition`, and GCS object metadata can't carry a CSP
  anyway (only standard fields and `x-goog-meta-*`, which GCS returns as `x-goog-meta-*`
  headers, not as the header itself).
- So the headers are a **CDN response-header rule** on the backend bucket, for every object
  (infrastructure.md): `Content-Security-Policy: default-src 'none'; img-src 'self' data:;
  media-src 'self'; style-src 'unsafe-inline'; sandbox` and `X-Content-Type-Options: nosniff`.
  An `<img>` of an SVG never runs script anyway; the header covers someone opening the SVG
  (or an HTML-typed file) directly at its address. Images, video, PDFs are unaffected.
- What bypasses the CDN goes without them: a public-read bucket's own
  `storage.googleapis.com/<bucket>/…` address. That origin isn't ours (no cookies of ours), so
  a script there can't reach the admin; still, infrastructure.md recommends the bucket readable
  **only by the CDN** (Q18), so the CDN address is the only way in.
- The bucket is readable by everyone (Q18 B), so its own address bypasses the CDN's headers
  (infrastructure.md, "The CDN"). Locally there is no such header; the test bucket holds our own
  test files.

## The Strapi file object (what chunk 10's `strapi::media(row)` builds)

From a `file` row, no other read (`formats` is stored JSON text in Strapi's shape):

```json
{ "id": 38, "documentId": "vaipw3ju1syr4fjte2vstyry", "name": "LaunchPad.jpg",
  "alternativeText": null, "caption": null, "focalPoint": null,
  "width": 1920, "height": 967,
  "formats": { "thumbnail": { "ext": ".jpg",
      "url": "https://media.<domain>/media/thumbnail_LaunchPad_0a1b2c3d4e5f6a7b.jpg",
      "hash": "thumbnail_LaunchPad_0a1b2c3d4e5f6a7b", "mime": "image/jpeg",
      "name": "thumbnail_LaunchPad.jpg", "path": null, "size": 5.71, "width": 245,
      "height": 123, "sizeInBytes": 5713 }, "small": { … }, "medium": { … }, "large": { … } },
  "hash": "LaunchPad_0a1b2c3d4e5f6a7b", "ext": ".jpg", "mime": "image/jpeg", "size": 38.91,
  "url": "https://media.<domain>/media/LaunchPad_0a1b2c3d4e5f6a7b.jpg", "previewUrl": null,
  "provider": "local", "provider_metadata": null,
  "createdAt": "…Z", "updatedAt": "…Z", "publishedAt": "…Z" }
```

- `url` and each format's `url` are full addresses (a difference from the local-provider
  Strapi LaunchPad was seeded with; the same shape Strapi's own cloud providers answer). 10's
  contract tests compare `url` by its file name, an allowed difference.
- `provider`: Strapi answers `"local"`; ours stores `contrapi`. 10 answers `"local"` for parity
  unless the owner prefers ours.
- Multiple media (`product.images`): an array ordered by `product_image.position`.
- Single media not set: `null`; 10 drops its placeholder.
- Image blocks: the block's object is refreshed from the `file` row by `id` on read (media-fields.md),
  so a replaced file shows its new address in old blocks.
- populate: 08's catalogue `content::media_fields(t)` (media-fields.md) replaces 10's short list;
  one `file` read by id `IN (…)` per request.

## How it is checked

- After a confirm (checked 2026-12-23 on the test bucket): `curl -I <url>` 200 with the found `Content-Type` and
  `Cache-Control: public, max-age=31536000, immutable`; the same `url` text in the row, the
  entity and the REST answer.
- In the cloud: the same `curl -I` through the CDN shows the two security headers and
  `Age`/cache hits on the second request; the bucket's own address answers 403 (Q18 A).

# What the deployment needs (for the coordinator and the pipeline)

## What Vantage already does

- `auth: identity` on GCS: ADC on the desktop, the metadata server on the cloud (Workload
  Identity). No keys, no secrets for the buckets on any profile (Q17 B).
- Profiles: `${profile.media_bucket_url}`, `${profile.image_bucket}`, `${profile.image_url}` in
  the datasources, `${profile.max_image}` through `application.yaml`'s `media_max_mb`.

The cloud side (buckets, CDN, CORS, roles, Workload Identity) is `infrastructure.md`, built by
the owner's Terraform. This note is the app side, as built 2026-12-23.

## App settings

| where | what |
|---|---|
| env files / environment, every profile | `MEDIA_BUCKET_URL`, `IMAGE_BUCKET`, `IMAGE_URL`, `MAX_IMAGE` (infrastructure.md "Profile variables"); an unset one stops the connect |
| `application.yaml` variables | `media_max_mb: "${profile.max_image}"` (20 when not a number, at most 100: one PUT), `media_formats: thumbnail:245x156,large:1000,medium:750,small:500` |
| `Dockerfile` server stage | `USER root`, `apt-get install -y --no-install-recommends imagemagick file`, `USER vantage`; `COPY --chmod=755 scripts/media-tool /app/project/scripts/media-tool`. Checked: the image builds on `romaninsh/vantage-server:1.21.1` (Debian bookworm, ImageMagick 6 `convert`/`identify`), the server starts with the ci profile, and `media-tool probe/render` work inside it |
| `.github/workflows/checks.yaml` | the stack job passes placeholder media addresses (CI has no bucket, Q11); the scenarios job needs nothing (no bucket, no tool in a scenario) |
| `composer.yaml` | nothing (no MinIO) |
| LaunchPad Next (when its API switches, chunk 10) | `IMAGE_HOSTNAME=<CDN host>` and a `/media/**` remote pattern (serving-and-rest-shape.md) |

## The demo files in production

`import_media_seed` runs on the desktop only (it reads the desktop's files folder). For a hosted
database: point a desktop profile at that database and buckets and run it there, or copy the 115
files with the GCS JSON API (`Cache-Control: public, max-age=31536000, immutable`, the exported
`Content-Type`, the same keys) and then run `media_fill_addresses` on the desktop against that
profile.

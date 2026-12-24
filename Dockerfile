# syntax=docker/dockerfile:1
# The `admin` API (api/admin.yaml) with its web frontend (web/admin/) on vantage-server.
#   docker build --platform linux/amd64 -t contrapi .
# Run it with VANTAGE_PROFILE (prod, ci) and the profile's keys as environment variables
# (SECRET_POSTGRES_URL); no .env file goes into the image. Health: GET /v1/ready.
# The server matches the desktop app (1.21); the web builder is the same release's
# vantage-web-dev, which keeps web/admin/dist built.
ARG WEB_DEV=romaninsh/vantage-web-dev:1.21.5
ARG SERVER=romaninsh/vantage-server:1.21.5

# The built site is plain files, so this stage runs natively even when the image is for another
# platform. No vite.config.* on purpose (FEEDBACK.md); Tailwind is precompiled in src/.
FROM --platform=$BUILDPLATFORM ${WEB_DEV} AS web
ARG API=admin
COPY --chown=node:node web/${API} /app
RUN node /opt/vantage/entrypoint/main.mjs build --out /app/out

FROM ${SERVER}
ARG API=admin
# Chunk 08: the Media Library's image tool (scripts/media-tool, datasource/media_tool.yaml) runs
# ImageMagick and file(1), and Python's standard library for SVGs (scripts/media-svg.py; SVG
# never reaches ImageMagick). The base image is Debian bookworm running as `vantage`: install as
# root, then back to `vantage`. Our restrictive ImageMagick policy replaces the system one too, so
# ImageMagick run any other way inside the image has the same limits as the tool's. The tool runs
# one command at a time, oldest upload first (scripts/media-queue.py): a 48 MP photo takes most of
# the 512 MB the hosted server gets.
USER root
RUN apt-get update \
 && apt-get install -y --no-install-recommends imagemagick file python3 \
 && rm -rf /var/lib/apt/lists/*
COPY scripts/imagemagick/policy.xml /etc/ImageMagick-6/policy.xml
USER vantage
COPY --chmod=755 scripts/media-tool /app/project/scripts/media-tool
COPY scripts/media-svg.py /app/project/scripts/media-svg.py
COPY scripts/media-queue.py /app/project/scripts/media-queue.py
COPY scripts/imagemagick/policy.xml /app/project/scripts/imagemagick/policy.xml
# What the server reads. No page/ (the API exposes no page actions), no script/ or policy/
# (none in the project); add a COPY line when one appears.
COPY application.yaml /app/project/application.yaml
COPY datasource /app/project/datasource
COPY table /app/project/table
COPY api /app/project/api
COPY action /app/project/action
# Rhai modules the actions import (delete_entries: lib/content.rhai).
COPY lib /app/project/lib
COPY --from=web /app/out /app/web
# This image is the hosted demo, so its sign-in page shows one button per demo account
# (docs/demo-accounts.md). An installation of your own leaves this line out.
COPY deploy/hosted-demo/settings.json /app/web/config/settings.json
# The admin runs with `--static /app/web`; the content API (VANTAGE_API=strapi) runs without it, so
# its address serves /api only (vantage-terraform's `contrapi`, `apis:`).
ENV VANTAGE_API=${API}

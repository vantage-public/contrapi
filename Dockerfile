# syntax=docker/dockerfile:1
# The `admin` API (api/admin.yaml) with its web frontend (web/admin/) on vantage-server.
#   docker build --platform linux/amd64 -t contrapi .
# Run it with VANTAGE_PROFILE (prod, ci) and the profile's keys as environment variables
# (SECRET_POSTGRES_URL); no .env file goes into the image. Health: GET /v1/ready.
# The server matches the desktop app (1.20: sign_in's session.check_password, returns:); the web
# builder matches the dev container that keeps web/admin/dist built (web_dev_status).
ARG WEB_DEV=romaninsh/vantage-web-dev:1.16.6
ARG SERVER=romaninsh/vantage-server:1.20.2

# The built site is plain files, so this stage runs natively even when the image is for another
# platform. No vite.config.* on purpose (FEEDBACK.md); Tailwind is precompiled in src/.
FROM --platform=$BUILDPLATFORM ${WEB_DEV} AS web
ARG API=admin
COPY --chown=node:node web/${API} /app
RUN node /opt/vantage/entrypoint/main.mjs build --out /app/out

FROM ${SERVER}
ARG API=admin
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
ENV VANTAGE_API=${API}
CMD ["--static", "/app/web"]

# 11 Preview: features

The entry on the site itself, beside its form. Spec: `notes/preview.md`.

| feature | frontend | backend | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| Preview panel in the edit view: "Open preview", disabled until saved | `PreviewSidePanel` | `preview/preview-url` | | built | | web/admin/src/components/preview.tsx |
| Panel hidden for types without a page, and when no site is set up | `PreviewSidePanel` | handler answers null | | built | preview-paths, preview-off | Strapi links to its docs instead ("Set up preview") |
| The entry's address per type, locale and version | | `config/admin.ts` `getPreviewPathname` | | built | preview-paths | `preview_entry` |
| An entry without a slug says so | | (opens /blog/undefined) | | built | preview-no-slug | ours |
| Full-window preview page with the site in a frame; the locale and version in the URL | `Preview.tsx` | | | built | | web/admin/src/pages/PreviewPage.tsx |
| Draft / Published tabs | `PreviewHeader` | | | built | preview-not-published | Published disabled until published |
| Copy link, close back to the edit view, desktop and mobile width | `PreviewHeader`, `Preview.tsx` | | | built | | |
| Open the site in a new tab | | | | built | | ours: for browsers that block cookies in frames |
| The edit form beside the site, closable, with Save and Publish | `Preview.tsx` (paid `cms-advanced-preview`) | | | built | | the edit view's own form |
| The site refreshes after Save and Publish | `strapiUpdate` message | | | built | | loaded again, not messaged |
| The site's address set by the administrator | | `CLIENT_URL`, `PREVIEW_SECRET` | `preview_settings` | built | preview-address | desktop "Preview settings" |
| Click a text on the site to edit it (paid) | `InputPopover`, `previewScript.js` | source maps in the REST answers | | postponed | | needs `strapi-encode-source-maps` (chunk 10) |
| Stage and assignee in the preview header (paid) | `Header.tsx` | | | postponed | | the form says which stage Publish needs |
| Keep the site's scroll position when it refreshes | `router.refresh()` | | | postponed | | needs the admin's address in the frontends |

# Publish and unpublish several locales at once

## What Vantage already does

- 06's `publish_entries`, `unpublish_entries` and `check_publish`: atomic, check-then-write,
  the `publishing` flag, trees, the role check. This chunk widens their `locale` to a list; no
  new action.
- The run's refusal reaches the web whole (`fail()`); the rows' badges update live (06
  `status.md`).

## What the user sees in Strapi

Edit view, right panel of a D&P localized type, under Publish/Save: **Publish Multiple Locales**
(secondary, list icon) and **Unpublish Multiple Locales** (danger), disabled on the Published
tab or without publish permission (`CMHeaderActions.tsx:BulkLocaleAction`). Each opens a modal of
the same name: a table with a checkbox per locale of the document, columns **Name** (locale
name), **Status** (Draft / Published / Modified pill), **Publication Status** ("Ready to
publish", "Already published", or the validation errors with a link), and **Publish** /
**Unpublish** in the footer, enabled when at least one ticked row can be acted on (publish:
not Published and without errors; unpublish: not Draft). Only the current locale is validated in
the browser; the others on the server.

## What the original's code does

`publishMany` / `unpublishMany` with `{ documentIds: [id], params: { locale: [codes] } }` →
`document-manager.ts:publishMany` / `unpublishMany`: one transaction over every locale; a
validation error in any locale fails the whole request. Permission per locale (`canPublish`
holds the locales the user may publish).

## Anti-patterns, and what we do instead

| Strapi | ours |
|---|---|
| Only the open locale is validated before the click; another locale's error appears after the failed request | `check_publish` with `locales` reports each locale's first problem in the table before anything is sent |
| Status from the browser's copies of each locale (may be stale) | the rows' live `status` |

## Our design

### `publish_entries`, `unpublish_entries`, `check_publish`: `locales`

- New optional param `locales` (array of codes). Exactly one of `locale` / `locales` on a
  localized type: both → `Give either locale or locales`; neither → the existing `Name the
  locale to publish` (`…to unpublish`, `…to check`). Each code configured, else
  ``Unknown locale `de` ``. Duplicates ignored. The pairs (document × locale) count toward the
  100 limit (`Publish at most 100 entries at once`).
- Every pair goes through 06's steps unchanged: all drafts checked first (nothing written when
  one breaks a rule), then each pair published in the order given (documents, then locales).
  A pair without a draft in that locale → 06's `An entry to publish no longer exists` (the web
  only offers locales the document has).
- Messages (binding): one document, one locale: the problem as now ("Description is required",
  under the field); one document, several locales: `<locale name>: <problem>` ("French (fr):
  Description is required"); several documents: 06's `<entry label>: <problem>`, with
  ` (<locale name>)` after the label when several locales are given.
- `content::may_publish_locale(session, locale)` for each locale (chunk 09; today it is
  `may_publish(role)`).
- `unpublish_entries` with `locales`: pairs without a published row are skipped (06's rule), all
  skipped → `These entries aren't published`; `replace_draft` applies per pair.
- `check_publish` with `locales`: `entries` gets one item per pair, with `locale`, in the order
  given.

### Web: `BulkLocaleDialog` (new, edit view panel; Ark UI Dialog in Strapi's layout and words)

- Buttons in `EntryPanel` under Publish/Save on D&P localized types for roles that may publish,
  disabled on the Published tab.
- Rows: the document's locales (from the switcher's collection, current locale first), Name =
  locale name, Status = the row's live `status`, Publication Status from `check_publish({ type,
  document_ids: [id], locales })` on open and on Refresh. Ticking as Strapi (rows that can't be
  acted on aren't tickable). Footer **Publish** → `publish_entries({ …, locales: ticked })`, toast
  "Published N locales"; **Unpublish** → confirm "Unpublish N locales? They stay as drafts." →
  `unpublish_entries`, toast.
- A refusal (a locale changed meanwhile) → toast with the message, table refreshed.
- The list's bulk publish (06 `bulk.md`) stays one locale (the list shows one locale).

## How it is checked

- Scenario `multi-locale-publish` (refusal naming the locale, nothing published; both
  published; a first publish of two locales; unpublish of two).
- Browser: Orbit with an en draft Modified and a fr draft missing its description: the table
  shows the problem on fr; tick en only and publish; fix fr in its tab; Refresh; publish fr.

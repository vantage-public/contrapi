# 01 Content lists: questions

## Open

- Q1 (List columns and labels): http://localhost:1337/admin/content-manager/collection-types/api::redirection.redirection?plugins[i18n][locale]=en
  Strapi shows the row id as the first column and link, raw field names as headers
  (`CREATEDAT`), long dates and a search icon. Proposed: hide id, link the title column, human
  labels ("Created"), relative dates, an always-open search box. Keep Strapi's exact look, or
  take these improvements?
- Q2 (Prices): http://localhost:1337/admin/content-manager/collection-types/api::product.product?plugins[i18n][locale]=en
  `price` is a whole number (1300) that the site prints as dollars. Show it as "$1,300" in our
  lists, or as the plain number like Strapi?

## Answered

- Q1 (List columns and labels, 2026-12-16): keep our improvements (id hidden, title linked,
  readable headers, relative dates with the exact date on hover, search box always open).
- Q2 (Prices, 2026-12-16): shown as dollars ("$1,300"), as built.
- Look (2026-12-16): keep the current light Strapi-like look as is; no dark mode for now.
- Menu dots (2026-12-16, the user asked why every menu item has a grey dot): they are plain
  bullets copied from Strapi's menu, coloured like the text (indigo when current). They carry
  no meaning today. Decision: give them meaning. Grey = nothing waiting; amber = the type has
  draft or modified entries not yet published (live). Chunk 09 turns it into "waiting for you"
  per role (reviewer: to review; translator: missing translations). → round 2 of 01, then 09.

- Q3 (Entry ids for new entries, 2026-12-16): Strapi's 24-character lowercase style for new
  entries' `document_id`. → chunk 02.

## Postponed

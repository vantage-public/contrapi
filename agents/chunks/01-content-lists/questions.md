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

- Q3 (Entry ids for new entries, 2026-12-16): Strapi's 24-character lowercase style for new
  entries' `document_id`. → chunk 02.

## Postponed

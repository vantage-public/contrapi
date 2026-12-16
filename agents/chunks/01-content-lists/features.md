# 01 Content lists: features

Specs: `notes/content-model.md` (tables, columns, seed) and `notes/list-view.md` (menu, lists,
our design). No scenario tests in this chunk: it is reads and display, plus Delete (checked by
reading the rows after a delete, see list-view.md "How it is checked").

| feature | frontend | backend | database | status | scenario | notes |
|---|---|---|---|---|---|---|
| The 12 content-type tables, scalar columns and common columns | (Content-Type Builder) | `src/api/*/content-types/*/schema.json` | `articles` … `testimonials` | built | | content-model.md |
| Seed import of the 12 types (137 rows, en/fr, drafts and published) | | | data.db | built | | `seed/<table>.json` |
| Sign-in at Vantage's minimum (`session:`, stock screen, person table) | /admin/auth/login | admin auth | `admin_users` | built | | list-view.md "What Vantage already does"; Strapi's own sign-in pages are Around the request |
| Desktop admin: a binder per table, menu in two groups | | | | built | | list-view.md "Desktop (admin)" |
| Left menu: collection and single types with counts, search, current highlighted, locale kept | /admin/content-manager | `content-types.ts` | `strapi_core_store_settings` | built | | 9 collection types (User left out) |
| List columns per type (default columns, title column links) | list view | `strapi_core_store_settings` `layouts.list` | | built | | id hidden, relation/media/component columns arrive in 03/04/08 |
| Status column (Draft / Published / Modified) | list view | `document-metadata.ts:getStatus` | `published_at`, `updated_at` | built | | computed column `status` |
| Available in (locales of the document) | list view | `document-metadata.ts:getAvailableLocales` | `locale` | built | | computed column `locales`; editing translations is 07 |
| Locale picker (localized types only) | list view | i18n | `i18n_locale` | built | | en default, fr |
| Quick search | list view `_q` | `search.ts:applySearch` | | built | | `search_text` + `like` on the web |
| Filters popover and chips | list view | `Filters` | | partly | | id/documentId left out; chips in the URL (`filters`). Operators the API's `where` has: text contains / is / is not; numbers is, is not, >, ≥, <, ≤; dates on or after / before; booleans; Status is / is not. Not yet: is null, case-sensitive variants, starts/ends with (the API's `where` has none: FEEDBACK.md), relation fields (03) |
| Sort by column, default sort per type | list view | | | built | | |
| Pagination and page size (10/20/50/100) | list view | | | built | | |
| Empty state | list view | | | built | | + "No entries match / Clear filters" (ours) |
| Single type opens its one document directly | /single-types/... | `single-types.ts` | | built | | read-only until 02 |
| Row actions: Edit, Open in new tab, Duplicate | list view ⋯ | | | not yet | | chunk 02 (they open the edit view) |
| Row action: Delete entry (this locale / all locales) | list view ⋯ | `collection-types.ts:delete` | both rows of the document | built | delete-entries | `action/delete_entries.yaml` (atomic, one action for all 12 types); "Are you sure?" with the locale choice; desktop row actions too |
| Bulk delete | list view, selection bar | `collection-types.ts:bulkDelete` | | built | delete-entries | same action with several document ids; Publish/Unpublish in the bar are chunk 06 |
| View settings: choose visible columns | list view gear | | | built | | local storage; "Configure the view" is YAML |
| Live updates of lists (ours) | | | | built | | Vantage pushes API and desktop writes |
| ⌘K command palette to any type or entry (ours) | | | | partly | | types and entries (title column, current locale, 5 per type; Enter opens the details drawer). Not yet: recent choices on top when empty |
| Menu dots: amber when a type has unpublished drafts or changes (ours) | menu | | | built | | `table/waiting_by_type.yaml`, one live query for all 12 types, one row per type and locale; the dots follow the locale picked in the list (logo, redirection: their one row); chunk 09 makes it per role |

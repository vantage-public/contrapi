# 07 Translations: questions

## Open

- Q6 (Strapi screens to confirm; the reference admin shows the register screen, so these were
  studied from the source): please sign in and check with us:
  - edit view locale switcher with statuses and "Create … locale":
    http://localhost:1337/admin/content-manager/collection-types/api::testimonial.testimonial
    (open one, then the locale select; testimonials exist in English only);
  - Fill in from another locale (globe icon) and Publish / Unpublish Multiple Locales (right
    panel): http://localhost:1337/admin/content-manager/collection-types/api::article.article/oqtq05m9iz4bryv5ryjf5wz2?plugins[i18n][locale]=fr
  - list locale picker: http://localhost:1337/admin/content-manager/collection-types/api::product.product?plugins[i18n][locale]=fr
  - Settings → Internationalization: http://localhost:1337/admin/settings/internationalization
    (rebuilt as a desktop page, not on the web).

## Answered

Implementer's build questions, decided by the coordinator 2026-12-16:
- The locale code format is checked in `add_locale` (hooks don't see the id on insert, in
  FEEDBACK.md); a raw script insert skips it, which only the unrestricted desktop admin can do.
  Accepted.
- `vista:` variables in place of `record:` ones in translations.yaml: accepted.
- `discard_draft` uses `may_write_locale` (not `may_publish_locale`) in chunk 09.
- "Compare with the source" and "Mark as translated" as desktop row actions: accepted.

- Q9 (wireframes, the user 2026-12-16): both approved as drawn ("Approve both"). PNGs:
  `mockups/side-by-side.approved.png`, `mockups/worklist.approved.png`. Build them in the
  Content Manager's current look.

- Q1 (shared fields, product slug, 2026-12-16): per language, like Strapi. Every LaunchPad field
  is per locale; no shared-field sync is built (no `save_shared_fields`, no shared-value hook).
  Correction notes added to 01 `content-model.md`, 02 `uid-slug.md`, `validation.md`, 06
  `publish.md`. → features.md ("won't"), scenario `slug-per-locale`.
- Q2 (fill in from another locale, 2026-12-16): fills the **form** only; nothing is stored until
  Save. Design: the form fills the entry's fields from the source record and shows the trees as
  a pending copy; Save sends `from_locale` + `filled_at` + the fields, and one atomic action
  (`create_translation` for a new locale, `save_filled_translation` for an existing one) writes
  the fields and copies the trees on the server. Ordinary saves stay record writes.
  → create-and-fill.md.
- Q3 (the source of a translation, coordinator 2026-12-16): tracked against the locale it was
  filled in or marked from, else the default. → worklist-and-outdated.md.
- Q4 (worklist place, coordinator 2026-12-16): a "Translations" entry in the Content Manager's
  left menu. → worklist-and-outdated.md.
- Q5 (marking a translation done, 2026-12-16): explicit **Mark as translated**.
  → worklist-and-outdated.md, side-by-side.md.
- Q7 (deleting a locale, 2026-12-16): deletes its entries (and their trees); desktop only; never
  the default; the confirm names the counts per content type. → locales.md.
- Q8 (locale codes, coordinator 2026-12-16): a format check, not Strapi's ISO list.
  → locales.md.

## Postponed

(none)

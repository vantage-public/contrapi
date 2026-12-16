# UID slug: generate from the target field, Regenerate, availability

Fields: `article.slug` (target `title`), `product.slug` (target `name`; per locale, corrected by 07: every LaunchPad field is per locale),
`page.slug` (no target, required, default `slug`).

## What the user sees

- A text input with, at its right end, a **Regenerate** button (circular-arrow icon; hovering it
  shows the word "Regenerate"). Clicking it fills the slug from the target field's current value.
- While typing (300 ms after the last key) a changed, non-empty, well-formed value is checked:
  **Available** (green check, disappears after 4 s) or **Unavailable** (red warning, stays).
  Not checked when the value equals the one loaded, except when duplicating.
- On a **required** UID that is empty when the form opens (a new page), the default is fetched
  and filled in: `slug`, or `slug-1`, `slug-2` … when taken.
- The slug does **not** follow the title as you type (Strapi 5): only Regenerate fills it.
  Ours (Q2, answered): on a new entry it follows the title until the user edits the slug or
  the entry is first saved; Regenerate stays.

## What the original's code does

- Admin `FormInputs/UID.tsx`: `useGetDefaultUIDQuery` only when the field is required and empty;
  `useGenerateUIDMutation` on Regenerate; `useGetAvailabilityQuery` when changed (or cloning),
  non-empty and matching `^[A-Za-z0-9-_.~]*$` (or the field's `regex`).
- Server `content-manager/server/src/services/uid.ts`:
  - `generateUIDField`: `slugify(target value)` (`@sindresorhus/slugify`); if that is empty, the
    field's `default` or the model name (`article`, `product`), slugified; then
    `findUniqueUID`.
  - `findUniqueUID`: drafts of the same locale whose value **starts with** the candidate; if the
    candidate itself is among them, append `-1`, `-2`, … until free.
  - `checkUIDAvailability`: count of **drafts** in the locale with exactly that value (its own
    draft included, which the form avoids by not checking an unchanged value).
- Routes `POST /content-manager/uid/generate`, `POST /content-manager/uid/check-availability`.

Slugify behaviour to match (seen in the seed): lower case; words split on spaces and
punctuation and joined with `-`; camelCase split ("AstroContent" → `astro-content`); Latin
accents to plain letters ("intégrer" → `integrer`, "Propulsé" → `propulse`); `&` → `and`;
leading/trailing/double dashes removed. Examples from the database:
`Case Study: How AstroContent Launched Their Marketing to New Heights` →
`case-study-how-astro-content-launched-their-marketing-to-new-heights`;
`Pas un guide pour intégrer Strapi avec Next.js` → `pas-un-guide-pour-integrer-strapi-avec-next-js`
(the dot in "Next.js" becomes a dash).

## Anti-patterns

- **Availability counts the entry's own draft** (the form works around it). → `check_uid` takes
  the document id and leaves its own rows out.
- **"Unavailable" is only a hint**; the draft saves anyway and publish fails later. → Save
  refuses a taken slug (validation.md).
- **A new entry's slug left empty or stale** unless the user remembers Regenerate. → It follows
  the title until edited or saved (Q2).

## What Vantage already does

- Action calls from the web with typed results (`returns:`), debounced by the page.
- Hooks refuse a taken or malformed slug for every writer (validation.md).

## Our design

- `lib/content.rhai`: `slugify(text)`: lower case, decamelize (a lower letter or digit followed
  by an upper letter gets a break), a transliteration map for Latin letters with accents
  (à â ä á ã å → a, ç → c, é è ê ë → e, î ï í ì → i, ô ö ó ò õ → o, û ü ú ù → u, ÿ ý → y, ñ → n,
  œ → oe, æ → ae, ß → ss), `&` → ` and `, every run of other characters → `-`, trimmed.
- Action `generate_uid { type, field, locale, values, document_id? }` → `{ value }`:
  `fields(type)[field]` must be a `uid`; target value from `values`; empty → the field's
  `default` or the type key; then the first free of `v`, `v-1`, `v-2` among drafts of the
  locale, leaving out the rows of `document_id` when the form edits an existing entry.
- Action `check_uid { type, field, locale, value, document_id? }` → `{ available }`: false when
  the value is malformed or another document's draft in the locale has it.
- Web `UidInput` (Ark UI field): text input, Regenerate icon button with tooltip, availability
  label (Available for 4 s / Unavailable), debounced 300 ms; on a new entry with a required UID
  it calls `generate_uid` once on open.
- **Follow the title (Q2)**: on the create form the slug is "linked": each change of
  the target field (`title`, `name`) calls `generate_uid` (debounced 300 ms) and sets the slug.
  The link breaks for good when the user types in the slug, clicks Regenerate (it sets the value
  once, as Strapi), or the entry is saved the first time. Existing entries never change their
  slug by themselves (links on the site stay stable). A small "follows the title" hint under the
  field while linked.
- Duplicating (Q5): `clone_entry` gives the copy the first free slug after the source's
  (`orbit` → `orbit-1`, same rule as `generate_uid`); the copy's edit view opens with the notice
  "Slug changed from orbit to orbit-1". An existing entry, so the slug no longer follows the
  title.
- ~~Non-localized `product.slug`: keeping it equal in every locale is chunk 07.~~ Corrected by
  07: every LaunchPad field is per locale (Strapi counts every `uid` as localized); nothing is
  kept equal across locales.

## How it is checked

`tests/scenarios/edit-entries.yaml#uid`: generation from a title with a colon and camelCase,
accents, a taken slug (`orbit` → `orbit-1`), the same slug free in another locale, the default
for an empty title (`article`) and for `page` (`slug`), availability with and without the own
document.

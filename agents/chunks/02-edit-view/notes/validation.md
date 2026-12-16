# Field rules: required, length, min/max, slug format and uniqueness

## What the user sees

Errors appear under the field, in red, after Save; a toast "There are validation errors in your
document. Please fix them before saving." Required fields carry a `*` after the label even on
draft & publish types, where they are only enforced on Publish (chunk 06). Strapi's messages:
"This value is required.", "The value is too long" / "too short" (with the limit), "The value
does not match the regex".

## What the original's code does

Two validators, both from the schema:

- Admin (`content-manager/admin/src/utils/validation.ts:createYupSchema`): on Save of a D&P type
  it validates with `status: 'draft'` (required and minLength skipped), on a non-D&P type with
  `'published'` (`DocumentActions.tsx:1384`). Max length is always checked. UID format
  `^[A-Za-z0-9-_.~]*$` always (line 284). Required here means not null **and not empty**.
- Server (`core/src/services/entity-validator/validators.ts`, called from
  `document-service/entries.ts` with `isDraft: !publishedAt`):
  - always: `maxLength`; **every `string` field gets a default max of 255**
    (`addMaxLengthValidator`); integer `max`; enumeration values; blocks structure
    (`blocks-validator.ts`).
  - only when not a draft (publishing, or any save of a non-D&P type): `required` (`notNil`:
    an empty string passes on the server), `minLength`, integer/float `min`, `regex`, UID format,
    and `unique` (uid fields are unique **among published rows of the same locale**,
    `addUniqueValidator`).
  - drafts: no uniqueness at all. Two drafts may share a slug; the UID input only says
    "Unavailable".
- No database constraint holds any of this (Strapi's tables have none).

## Rules per type (from `refs/launchpad/strapi/src/api/*/content-types/*/schema.json`)

| type | field | kind | rules |
|---|---|---|---|
| article | title | string | max 255 |
| article | description | text | **required**; hint "Appears on the /blog page" |
| article | slug | uid | target `title` |
| article | content | blocks | structure |
| blog_page | heading, sub_heading | string | max 255 |
| category | name | string | max 255 |
| faq | question | string | max 255 |
| faq | answer | text | |
| global | admin_title, add_to_cart, your_cart, buy_now | string | max 255 |
| logo | company | string | max 255 (`image` required: chunk 08) |
| page | slug | uid | **required**, default `slug`, no target |
| plan | name, sub_text | string | max 255 |
| plan | price | int | whole number |
| plan | featured | bool | default false |
| product_page | the six headings | string | max 255 |
| product | name, description | string | max 255 |
| product | slug | uid | target `name`; per locale (corrected by 07: every LaunchPad field is per locale) |
| product | price | int | whole number |
| product | featured | bool | default false |
| redirection | source, destination | string | max 255 |
| testimonial | text | string | max 255 |

No top-level field has `minLength`, `min`, `max`, `regex` or `unique`. They live in components
(chunk 04): `shared.seo` `metaTitle` required max 60, `metaDescription` required min 50,
`keywords`/`metaRobots` regex `[^,]+`; enumerations in `shared.button`, `shared.link`,
`items.input`, the cards. The rule engine below covers them so 04 only adds entries.

## When each rule applies (ours)

| rule | draft row (D&P) | published row, or any row of a non-D&P type |
|---|---|---|
| max length (255 default for `string`, else the field's) | yes | yes |
| whole number in Postgres `integer` range | yes | yes |
| UID characters `A-Z a-z 0-9 - _ . ~` | **yes** (ours; Strapi's form already does) | yes |
| Blocks structure | yes | yes |
| required: not null, not empty after trimming | no | yes |
| min length / min | no | yes |
| slug unique among **drafts** of the same locale, other documents | **yes** (decided in 01, index `article_slug_draft`) | — |
| slug unique among **published** rows of the same locale | — | yes, on publish (chunk 06, Strapi's rule) |

So in chunk 02 "required" bites only on non-D&P types (none of their scalar fields is
required) and on the published row chunk 06 writes; the scenario proves it with a direct write
of a published row.

Messages (no `": "` in them, so they reach any client whole):
- `Title can have at most 255 characters (this has 256)`
- `Description is required`
- `Slug can only contain letters, digits and - _ . ~`
- `Slug "orbit" is already used by another article in English`
- `Price must be a whole number`
- `Content isn't valid rich text (block 3 has no type)`
- (04) `Meta description needs at least 50 characters (this has 12)`

## Anti-patterns

- **The same rules in the client and the server, slightly different** (the form checks UID
  format on drafts, the server doesn't; the form treats "" as missing, the server doesn't). →
  One rule set in `lib/content.rhai`, run by the table hook for every writer (the web's
  `$flash()`, `create_entry`, `clone_entry`, the desktop, scripts). The web doesn't
  re-implement rules; it shows the hook's refusal under the field (and may show a live
  character counter and `*` from `describe_fields`).
- **Duplicate slugs accepted on drafts**, discovered only at publish. → Refused on save, with
  the clash named (and the availability check while typing).
- **A database without the constraints the app relies on.** → Plain schema keeps the draft-slug
  unique index and the one-draft-one-published index (01); the hook gives the readable message.

## What Vantage already does

- A `throw` in a `validate` hook refuses every write path (desktop form shows it under Save,
  API clients get it whole); `vantage-queries/references/hooks.md`.
- Column `type: int` and `bool` already refuse other types on the desktop form.

## Our design

- `content::fields(type)` holds the table above. `content::check(type, record)` checks the row
  as it will be stored (draft or published decides which rules apply: `record.published_at ==
  ()` on a D&P type means draft) and throws the first broken rule. Every message **starts with
  the field's label**, so the web can put it under that field when the refusal carries no field
  name (`$errors` when Vantage fills it from the hook: the implementer checks which happens).
- No action pre-checks fields any more (Q3 answer: saves are record writes); the hook is the
  only place.
- Slug uniqueness among drafts: in the `validate` hook of `article`, `page`, `product` and in
  `check_uid` / `generate_uid`: `table(<type>).where("slug", v).where("published_at", "is", null())
  .where("locale", …)` (`"is", null()` on non-localized types) `.where("document_id", "ne",
  record.document_id).count() > 0`.
- Blocks: parse with `parse_json("{\"b\":" + text + "}").b` (a top-level array can't be parsed
  directly); every block a map with `type` in paragraph, heading (`level` 1-6), list (`format`
  ordered/unordered), list-item, quote, code, image, link, text; `children` an array where the
  type has one. Seed content uses paragraph, heading 2/3/5, list unordered, list-item, image,
  text.

## How it is checked

`tests/scenarios/edit-entries.yaml`: `hook-guards` (direct writes: too long, required on a
published row, draft without description accepted, slug taken, slug in another locale, bad
characters, broken rich text), `create-*` and `save-slug-taken` (the same refusals through
`create_entry` and a save).

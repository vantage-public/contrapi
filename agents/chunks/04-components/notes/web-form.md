# Components in the edit form (web)

Single and repeatable components, nested ones, add / remove / reorder / collapse, required
fields inside components, and how Save writes component rows. Storage and rules:
`storage.md`. Scenarios: `tests/scenarios/components.yaml` (the writes; the widget itself is
checked in the browser).

## What Vantage already does

- Reading a parent's components: the has_many collections of the generated client
  (`plan.perks`, `plan.additional_perks`, `global.navbar`, `navbar.left_navbar_items`), live,
  sorted by `position` on the server. Nothing to build.
- Editing an existing component row: `useServo(model)` per row (`$isDirty`, `$errors`,
  `$revert`), `$flash()` sends only its dirty fields, rolls back with the hook's message.
- Adding / removing a row: `db.<entity>.create({...})` and `model.delete()`, optimistic.
- Every rule (fields, exactly one parent, owner, published row): the tables' hooks, for web,
  desktop and actions alike. The web repeats only what it needs for `*` and counters, from
  `describe_fields`.
- Someone else's change to a component row reaches the open form live; chunk 02's banner
  (`keyboard-and-live.md`) covers component rows the same way.
- Inputs: string, text and the counters from 02; `EnumSelect` and `JsonEditor` from 02's
  gallery are wired here.

## What the user sees (Strapi 5.58, `FormInputs/Component/*`, admin store layouts)

The reference admin shows the register screen, so this comes from the source and the stored
layouts; Q1 lists the screens to confirm.

- **Single component, empty** (`Initializer.tsx`): the field label, and a grey box with a ⊕ and
  "No entry yet. Click to add one."; a click adds an empty component (its defaults set,
  `createDefaultForm`).
- **Single component, set** (`NonRepeatable.tsx`, `Input.tsx`): the component's fields in a
  bordered box, laid out as its edit layout (`storage.md`, sizes 6 / 12 in the admin store);
  a trash button "Reset Entry" in the label row removes it (on Save).
- **Repeatable** (`Repeatable.tsx`): label with the count, "Perks (4)"; one accordion row per
  item, its header the item's main field (`text`, `meta_title`, `firstname`…), empty when the
  field is; per row a trash "Delete" and a drag handle "Drag" (desktop) or "Move up" / "Move
  down" (narrow screens); "Add an entry" under the list; empty list: "No entry yet. Click to add
  one.". One item open at a time: a new item opens, the others close; a dragged item closes
  all; on a refused save the first item with an error opens.
- **Keyboard reorder** on the handle: Space grabs ("…, grabbed. Current position in list: 2.
  Press up and down arrow to change position, Spacebar to drop, Escape to cancel."), arrows
  move ("…, moved. New position in list: 3."), Space drops, Escape cancels; announced to
  screen readers.
- **Nested** components render inside their parent's box the same way (navbar → left / right
  navbar items; footer → three link lists), each list reordering on its own.
- `max` reached: toast "You have already reached the maximum number of fields" (no LaunchPad
  field has a max, Q4).
- Nothing is written until **Save**: add, remove, reorder and edits are form state; Save sends
  the whole document (`DocumentActions.tsx`), the server diffs it (`storage.md`).
- 5.66 adds "Use existing content…" / "Replace content…" (copy another entry's component);
  LaunchPad's 5.58 doesn't have it (Q5).

Where the fields sit (edit layouts, chunk 02 `edit-form.md`): `seo` full width at the end of
article, blog_page, page, product_page, global; global: navbar, footer, seo first; plan: CTA,
perks, additional_perks; product: perks; testimonial: user. Inside navbar: left items (12), logo
(6, 03), right items (12); footer: logo (03) and description, copyright and designed by, built
with, then the three link lists.

## Anti-patterns

- **The whole document on every save**, diffed and partly re-created by the server. → Only
  changed rows are written; an untouched component isn't sent.
- **An add or remove that exists only in the form until a whole-document save.** Kept as the
  user sees it (nothing changes before Save), but Save sends one record write per changed row.
- **Labels from raw field names** (`sub_heading`, `metaTitle`, `CTAs`). → Humanised labels as
  in 02 ("Sub heading", "Meta title", "CTA").

## Our design

### Screens and components (web/admin, names binding)

- `ComponentField` (single): empty state button "No entry yet. Click to add one."; when set,
  its fields in a bordered box and an icon button "Remove" (Strapi's "Reset Entry"; Q6) in the
  label row.
- `RepeatableField`: label "<Label> (<n>)", an Ark UI `Accordion` (one open), per item header =
  main field value, "Delete" and a drag handle (pointer and keyboard, with the live-region
  announcements above), "Move up" / "Move down" below the `md` breakpoint, "Add an entry"
  button, the empty state.
- `ComponentFields`: renders a component's fields from `describe_fields`, recursing into its own
  component fields (so navbar and footer, and 05's deeper trees, need nothing new).
- Placeholders for fields that wait: navbar / footer `logo` "Relation, chunk 03"; seo
  `meta_image`, person `image` "Media, chunk 08" (as 02 does for top-level ones).
- Gallery (`/gallery`): each in every state: empty, one, many (the 6 perks of Pro), long main
  field, an item with an error, nested (a footer with three lists), read-only (published row).

### Form state

The edit view keeps, beside the entry's draft (02), a tree per component field:

- an existing row: its model, edited through `useServo` (dirty fields only);
- a new row: a local object with a temporary key, its defaults from `describe_fields`, and its
  place (the parent's id, or the parent's temporary key when the parent is new too);
- a removed row: marked, hidden, kept until Save (Revert brings it back);
- the list order: the items' order on screen; `position` is derived at Save.

Save is enabled when the entry draft or any component node is dirty; ⌘S as 02.

### Save: separate record writes, in four steps

1. the entry's own draft (`$flash()`, as 02);
2. inserts, parents before children: `db.<entity>.create({ fields…, <parent column>: <parent
   id>, position })`; a child of a new parent waits for its parent's id;
3. patches of changed rows: dirty fields, and `position` of the rows whose number changed
   (the list renumbered 1..n);
4. deletes, children before parents (the hook refuses a parent that still has children).

Within a step the writes go out together (the client batches writes made in one tick); the
steps are awaited in order. Refusals: the item whose write was refused opens, the message goes
under the field it starts with (02's rule), else under the component's label; the toast is
02's. Writes that succeeded stay; the refused nodes stay dirty, so a second Save sends only what
is left.

**Why record writes, not one atomic "save entry" action:**

- The decision: saves from the web are record writes validated by hooks (chunk 02, Q3). An
  action would be a second save engine, the whole-document save that is the anti-pattern above,
  and would lose 02's dirty-fields merge (two editors on different fields both keep theirs) and
  the per-field rollback the client gives.
- Every rule on a component is a rule of one row (fields, one parent, a single place taken,
  owner, published row), so each write is valid or refused on its own. No rule in LaunchPad's
  model spans rows (no required component field, no repeatable `min` / `max`, Q4), so a save
  that lands partly never stores an invalid entry; it leaves an edit half-saved, which the form
  still shows as unsaved, with the reason.
- The rules that could refuse one write and not another (owner, published row) judge the same
  entry row for every write of the save, so in practice a save is refused whole or not at all.
- A partial reorder (one `position` patch refused) gives at worst two items with one number;
  reads sort by `position`, then `id`, and the next Save renumbers.
- Writes that must land together are actions with `atomic: true`: deleting and duplicating an
  entry (`entries.md`), publishing (06). Not saves.

### Required fields inside components

- `describe_fields(type)` (extend chunk 02's action) also returns component fields:
  `#{ name: "seo", kind: "component", label: "SEO", component: "seo", single: true,
  entity: "seos", column: "page_id", main_field: "meta_title" }`, and `describe_fields(<component
  key>)` returns a component's own fields (with `values` for enums, `default`), so the web
  needs no copy of `storage.md`.
- The form shows `*` on `Meta title` and `Meta description` and their counters (60 max, 50
  min) as 02 does for top-level fields. Before Save the web checks what the hook checks:
  max length always; required and min length only when the entry is not a draft of a draft &
  publish type (blog_page, product_page: always). An absent seo requires nothing.
- On publish (06) the same rules apply to the copy; 06 decides how the publish dialog lists
  them.

### Who may edit

- A published row (D&P types) shows its components read-only, like its fields (02).
- An author on someone else's entry: read-only, as 02 (the hooks refuse anyway).

## How it is checked

- `tests/scenarios/components.yaml`: add, reorder, edit, remove, nested remove order, one
  parent, single place taken, move refused, required on draft vs blog_page, enum and JSON
  checks, owner, published row.
- Browser: add/remove/reorder perks on a plan draft, Save, reload: same order; keyboard reorder
  with a screen-reader announcement; a seo on blog_page without meta title refused under the
  field; two tabs: a perk added in one appears in the other.
- `describe_fields` over the API: `curl` / the smoke script.

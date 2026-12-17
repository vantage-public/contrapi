# The dynamic zone in the edit form (web)

Add a block from a picker, add above or below, reorder across types, delete, collapse, and edit
the block's fields and nested components; how Save writes it. Storage and rules: `storage.md`.
Scenarios: `tests/scenarios/dynamic-zones.yaml` (the writes; the widget is checked in the
browser).

## What Vantage already does

- Reading a zone: `page.dynamic_zone` (and `article`, `product`, `blog_page`, `product_page`)
  is a live has_many collection of `blocks`, sorted by `position` on the server.
- Reading the blocks' contents in one go per type: `db.hero_blocks.where({ block_id: [ids] })`
  (`in` on the wire); nested components through 04's collections (`hero.ctas`,
  `graph_card.top_items`).
- Editing, adding and removing rows: `useServo` / `$flash()`, `create()`, `delete()`, optimistic,
  rolled back with the hook's message, as 04.
- Every rule (allowed components, one row per block, type can't change, owner, published row):
  the hooks. The web repeats only the allowed list, which it gets from `describe_fields`.
- 04's web pieces are reused as they are: `ComponentFields` (recursing into nested components),
  `RepeatableField`, `ComponentField`, the four-step Save, the drag-and-drop with
  announcements, the placeholders.

## What the user sees (Strapi 5.58: `FormInputs/DynamicZone/*`, checked in the 5.58 build in
`refs/launchpad/strapi/node_modules/@strapi/content-manager`)

The reference admin shows the register screen, so this is from the source (Q1).

- **Empty zone**: only a centred button "Add a component to Dynamic Zone" (⊕). Clicking it turns
  the button into "Close" and opens the **picker** below it: title "Pick one component", an
  accordion of categories (here one, "Dynamic-zone", open), each a grid of cards with the
  component's icon and name. Clicking a card adds that block at the end and closes the picker.
- **Zone with blocks**: above the list, a pill "Dynamic Zone (8)" (label and count); the blocks
  as a numbered list with a line joining them; the add button and picker under the list.
- **A block**: an accordion row; header = component icon, display name, and ` - <heading>` when
  the heading is set ("Hero - Launch your content into orbit"); on the right: "Delete Hero"
  (trash), "Drag" (handle), "Move up" / "Move down" (narrow screens), and "More actions" (⋯)
  with submenus "Add component above" and "Add component below", each listing the allowed
  components by category. Open, the block shows its fields in its edit layout
  (`storage.md`: hero's CTAs first, then heading / sub heading; features' four cards; form next
  to section: form, section, social media icon links, then heading / sub heading).
- Each block collapses on its own (several can be open). A new block opens and scrolls into
  view; a block with an error opens on a refused save.
- **Keyboard reorder** on the handle with the same announcements as 04's repeatables
  ("…, grabbed. Current position in list: 2 of 8. …").
- Nothing is written until **Save** (add, delete, reorder, edits are form state).
- `max` reached: toast "You have already reached the maximum number of fields"; `min` /
  `required` errors on the button ("There is 1 missing component"). LaunchPad sets none.
- An item whose component is unknown shows "Unknown component". Ours can't have one (the hook
  refuses unknown components).
- 5.66 adds "Use existing content…" (copy a block from another entry); 5.58 hasn't it (as 04 Q5:
  postponed).

## Anti-patterns

- **Whole-zone saves** (`storage.md`). → One record write per changed row.
- **Raw display names** (`Form_Next_To_Section`, `related_articles`) and a category shown as
  "Dynamic-zone". → Humanised labels; the picker's one group is "Dynamic zone" (Q2, Q3).
- **The picker as the only guard** of the allowed list. → The hook refuses; the picker shows
  only the allowed ones so a person never meets the refusal.

## Our design (web/admin, names binding)

### Components

- `DynamicZoneField`: the label pill "Dynamic zone (<n>)" (shown when n > 0), an ordered list of
  `BlockItem`, then `AddBlockButton` ("Add a component to Dynamic zone" / "Close") and
  `BlockPicker`.
- `BlockPicker`: title "Pick one component"; Ark UI `Accordion` of categories (one, "Dynamic
  zone", open), each a grid of cards (icon + label) for the zone's allowed components in
  `describe_fields` order. Keyboard: arrows move between cards, Enter adds.
- `BlockItem`: Ark UI `Collapsible` per block (independent); header icon, label, " - heading";
  actions "Delete <label>", drag handle "Drag" (pointer and keyboard, 04's announcements),
  "Move up" / "Move down" below `md`, and a `Menu` "More actions" with submenus "Add component
  above" / "Add component below" listing the allowed components. Body: 04's
  `ComponentFields` for the block's component (nested components and placeholders included).
- Placeholders: "Relation, waits for 03" for logos, faqs, plans, articles, products,
  testimonials; "Media, waits for 08" for images (as 04).
- Gallery (`/gallery`): the zone empty; with the picker open; Home's 8 blocks collapsed; one
  open with nested cards; a block with an error; a published (read-only) zone; an article zone
  whose picker shows two components; a block whose content row is missing (reads as empty
  fields).

### Form state (extends 04's)

Beside 04's trees, per zone: the list of blocks in screen order, each an existing block (its
model, its content row's model, 04's nested trees) or a new one (a temporary key, its
`component`, a new content node with defaults). A deleted block is marked and hidden until
Save (Revert brings it back). `position` is derived at Save.

### Save (04's four steps; what a zone adds)

1. the entry draft (02);
2. inserts, parents first: a new block `db.blocks.create({ <type>_id, component, position })`
   with its final position, then its content row `db.<k>s.create({ block_id, … })`, then its
   nested rows (04);
3. patches: changed fields, and `position` of every block whose number changed (the list
   renumbered 1..n, so "Add component above" patches the blocks below it);
4. deletes, children first: a deleted block's nested rows, its content row, then the block.

**Why record writes, not an `add_block` action**: as 04 (`web-form.md`, "Why record writes").
A block and its content row are two inserts; both are judged on the same entry row (owner,
published), and nothing in a block is required, so in practice either both land or neither. If
the content insert alone fails, the block stays and reads as that component with empty fields;
the node stays dirty and the next Save inserts the row. Duplicate positions in between are
harmless (reads sort by `position`, then `id`).

### Reading the zone

On opening an entry: the zone's blocks (one read), then one read per component type present
(`where({ block_id: [ids] })`), then 04's nested collections for the open blocks only (a
collapsed block needs its header, which is the content row's `heading`). Keep it within the
query budget of the edit view (the Performance phase, `vantage-debugging/references/performance.md`).

### `describe_fields` (extend)

A type with a zone gets, in layout order:

```
#{ name: "dynamic_zone", kind: "dynamic_zone", label: "Dynamic zone", entity: "blocks",
   column: "page_id",
   components: [ #{ key: "hero_block", label: "Hero", icon: "LayoutTemplate",
                    category: "Dynamic zone", entity: "hero_blocks", main_field: "heading" }, … ] }
```

`describe_fields("<block key>")` returns its fields as 04 does for a component.

### Who may edit

A published row's zone is read-only (no add, delete, drag, menu); an author on someone else's
entry likewise, as 02 and 04.

## How it is checked

- Scenarios: add (allowed, refused), fill, add above, reorder across types, type can't change,
  delete with its tree, owner, published row, delete and duplicate entries.
- Browser: on a page draft add an FAQ from the picker, Add component above on Features, drag CTA
  to the top, Save, reload: same order; an article's picker shows two components; keyboard
  reorder with the announcement; two tabs: a block added in one appears in the other.

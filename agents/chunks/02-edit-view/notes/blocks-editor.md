# The Blocks rich-text editor (`article.content`)

## What the user sees

A bordered editor the full width of the form, with a toolbar on top:

- a **block type** select ("Select a block"): Text, Heading 1 … Heading 6, Quote, Code block,
  Numbered list, Bulleted list, Image;
- modifier toggles **Bold** (⌘/Ctrl+B), **Italic** (⌘I), **Underline** (⌘U), **Strikethrough**
  (⌘⇧S), **Inline code** (⌘E), and **Link** (popover: Text, Link "Paste link", Rel (optional),
  Target (optional), Remove / Cancel / Save);
- list indent/outdent buttons on lists; **Expand** (full-screen editor) / **Collapse**.

Markdown shortcuts at the start of a line: `#` … `######` headings, `>` quote, ```` ``` ```` code
block (with a language select, Prism highlighting), `-`/`*` bulleted, `1.` numbered, `![`
image. Each block has a drag handle; with the handle focused, arrow keys move it ("Move up",
"Move down", announced to screen readers). An image block opens the Media Library picker and
can take dropped files.

## What the original's code does

- `admin/.../FormInputs/BlocksInput/*` (Slate editor, 4,028 lines): blocks in `Blocks/`
  (Paragraph, Heading, List, Quote, Code, Image, Link), `Modifiers.tsx`, `BlocksToolbar.tsx`,
  `EditorLayout.tsx` (expand), `plugins/withStrapiSchema.ts` (normalises to the schema).
- Stored as JSON text: an array of Slate nodes, e.g.
  `[{"type":"heading","level":2,"children":[{"type":"text","text":"…","bold":true}]},
  {"type":"list","format":"unordered","children":[{"type":"list-item","children":[…]}]},
  {"type":"image","image":{url, alternativeText, width, height, formats…},"children":[{"type":"text","text":""}]}]`.
- Server `entity-validator/blocks-validator.ts` checks the structure on every save (drafts too).

## What the database shows

`articles.content` holds the JSON; in the seed the block types used are paragraph, heading
(levels 2, 3, 5), list unordered with list-item, image; text leaves only (no links or code).
Up to ~6.5 KB per row.

## Anti-patterns

- None in behaviour. The editor is large because Strapi built every piece on Slate by hand; we
  reuse a library and keep Strapi's stored shape.

## What Vantage already does

- Stores and serves the JSON text column; `fields(type).content.kind == "blocks"` lets the hook
  check its shape (validation.md). Nothing for rendering: the editor is web-only.
- The desktop admin shows `content` as plain JSON text in the Details form (admin data view).

## Our design

- Web component `BlocksEditor` on **Slate** (`slate`, `slate-react`): Slate's node shape is the
  shape Strapi stores, so the seed and the LaunchPad site's renderer (`@strapi/blocks-react-
  renderer`) keep working with no conversion. Ark UI for the toolbar (Select for the block type,
  ToggleGroup for modifiers, Popover for Link, Dialog for Expand).
- Same features as above; code-block language list and Prism highlighting included. Image
  blocks: shown read-only (thumbnail from `image.url`, alt text) until chunk 08 brings the media
  picker; the Image entry in the block select is disabled with "Arrives with the Media Library".
- Saved as JSON text in the record draft's `content` field (`$flash()` sends it only when it
  changed; `create_entry` `values.content` on a new entry).
- Gallery (`/gallery`): empty, the seed article "Not a Guide …", every block type, every
  modifier, a long document, read-only.

## How it is checked

Display and input only: no scenario beyond the hook's structure check (a broken `content`
refused, in `validation.md`). Checked in the browser on the seed articles: open, change a
heading, save, reopen; the LaunchPad page for that article still renders (draft mode).

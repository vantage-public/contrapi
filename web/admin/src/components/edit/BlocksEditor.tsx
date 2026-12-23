import { Popover } from "@ark-ui/react/popover";
import { Select, createListCollection } from "@ark-ui/react/select";
import { Portal } from "@ark-ui/react/portal";
import {
  Bold, Check, ChevronDown, Code, GripVertical, ImageOff, IndentDecrease, IndentIncrease, Italic,
  Link as LinkIcon, Maximize2, Minimize2, Strikethrough, Underline,
} from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  createEditor, Editor, Element as SlateElement, Node, Path, Range, Text, Transforms,
  type BaseEditor, type BaseRange, type Descendant, type NodeEntry,
} from "slate";
import {
  Editable, ReactEditor, Slate, useReadOnly, useSlate, useSlateStatic, withReact,
  type RenderElementProps, type RenderLeafProps,
} from "slate-react";
import { withHistory, type HistoryEditor } from "slate-history";
import { CODE_LANGUAGES, grammarOf, Prism } from "./languages";
import { Tip } from "../ui";
import { MediaPicker } from "../media/picker";
import { useDb } from "../../db";
import { strapiFile, type FileRow } from "../../media";

/*
 * The Blocks rich-text editor (agents/chunks/02-edit-view/notes/blocks-editor.md), on Slate.
 * Slate's node shape is the JSON Strapi stores, so a value is read and written as it is:
 *   [{ "type": "heading", "level": 2, "children": [{ "type": "text", "text": "…", "bold": true }] }, …]
 * Blocks: paragraph, heading (1-6), quote, code (language), list (ordered/unordered) of
 * list-item, image (chosen from the Media Library, chunk 08: the file object as Strapi embeds it); inline: link, text.
 */

export type BlockElement = {
  type: string;
  children: Descendant[];
  level?: number;
  format?: "ordered" | "unordered";
  language?: string;
  url?: string;
  rel?: string;
  target?: string;
  image?: { url?: string; alternativeText?: string | null; [k: string]: unknown };
};
export type BlockText = {
  text: string;
  type?: "text";
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  code?: boolean;
  prism?: string;
};
type PrismRange = BaseRange & { prism?: string };

declare module "slate" {
  interface CustomTypes {
    Editor: BaseEditor & ReactEditor & HistoryEditor;
    Element: BlockElement;
    Text: BlockText;
    Range: PrismRange;
  }
}

type Mark = "bold" | "italic" | "underline" | "strikethrough" | "code";
type BlockKind =
  | "paragraph" | "heading-1" | "heading-2" | "heading-3" | "heading-4" | "heading-5" | "heading-6"
  | "quote" | "code" | "list-ordered" | "list-unordered" | "image";

const EMPTY: Descendant[] = [{ type: "paragraph", children: [{ type: "text", text: "" }] }];

/** The stored JSON as Slate nodes; empty or unreadable text gives one empty paragraph. */
export function parseBlocks(json: string | null | undefined): Descendant[] {
  if (!json) return EMPTY;
  try {
    const v = JSON.parse(json);
    if (Array.isArray(v) && v.length > 0) return v as Descendant[];
  } catch { /* shown as empty; the hook refuses broken content on save */ }
  return EMPTY;
}

/** The JSON a value would be saved as once the editor has normalised it (text leaves typed). */
function canonical(json: string | null | undefined): string {
  const fix = (n: unknown): unknown => {
    if (!n || typeof n !== "object") return n;
    const o = n as Record<string, unknown>;
    if (typeof o.text === "string") return { type: "text", ...o };
    if (Array.isArray(o.children)) return { ...o, children: o.children.map(fix) };
    return o;
  };
  return JSON.stringify(parseBlocks(json).map(fix));
}

const isEl = (n: unknown, type?: string): n is BlockElement =>
  SlateElement.isElement(n) && (type === undefined || n.type === type);

/* ---------- editor behaviour ---------- */

const SHORTCUTS: Record<string, BlockKind> = {
  "#": "heading-1", "##": "heading-2", "###": "heading-3", "####": "heading-4", "#####": "heading-5", "######": "heading-6",
  ">": "quote", "-": "list-unordered", "*": "list-unordered", "1.": "list-ordered", "```": "code",
};

function lowestBlock(editor: Editor): NodeEntry<BlockElement> | undefined {
  return Editor.above(editor, {
    match: (n) => isEl(n) && Editor.isBlock(editor, n) && n.type !== "list",
    mode: "lowest",
  }) as NodeEntry<BlockElement> | undefined;
}

function currentKind(editor: Editor): BlockKind | null {
  if (!editor.selection) return null;
  const entry = lowestBlock(editor);
  if (!entry) return null;
  const [block, path] = entry;
  if (block.type === "list-item") {
    const list = Node.parent(editor, path) as BlockElement;
    return list.format === "ordered" ? "list-ordered" : "list-unordered";
  }
  if (block.type === "heading") return `heading-${block.level ?? 1}` as BlockKind;
  if (["paragraph", "quote", "code", "image"].includes(block.type)) return block.type as BlockKind;
  return null;
}

function setBlockType(editor: Editor, kind: BlockKind) {
  if (kind === "image") return;
  Editor.withoutNormalizing(editor, () => {
    Transforms.unwrapNodes(editor, { match: (n) => isEl(n, "list"), split: true, mode: "all" });
    const blocks = (n: Node) => isEl(n) && Editor.isBlock(editor, n) && n.type !== "list" && n.type !== "image";
    Transforms.unsetNodes(editor, ["level", "format", "language"], { match: blocks });
    if (kind.startsWith("list-")) {
      Transforms.setNodes(editor, { type: "list-item" }, { match: blocks });
      Transforms.wrapNodes(
        editor,
        { type: "list", format: kind === "list-ordered" ? "ordered" : "unordered", children: [] },
        { match: (n) => isEl(n, "list-item") },
      );
    } else if (kind.startsWith("heading-")) {
      Transforms.setNodes(editor, { type: "heading", level: Number(kind.slice(8)) }, { match: blocks });
    } else {
      Transforms.setNodes(editor, { type: kind }, { match: blocks });
    }
  });
}

function listItemAbove(editor: Editor) {
  return Editor.above(editor, { match: (n) => isEl(n, "list-item") }) as NodeEntry<BlockElement> | undefined;
}

function indent(editor: Editor): boolean {
  const entry = listItemAbove(editor);
  if (!entry) return false;
  const [, path] = entry;
  if (path[path.length - 1] === 0) return true; // the first item has nothing to nest under
  const list = Node.parent(editor, path) as BlockElement;
  Transforms.wrapNodes(editor, { type: "list", format: list.format, children: [] }, { at: path });
  return true;
}

function outdent(editor: Editor): boolean {
  const entry = listItemAbove(editor);
  if (!entry) return false;
  const [, path] = entry;
  const listPath = Path.parent(path);
  const outer = listPath.length > 1 ? Node.parent(editor, listPath) : null;
  if (isEl(outer, "list")) Transforms.liftNodes(editor, { at: path });
  else setBlockType(editor, "paragraph");
  return true;
}

const isMarkActive = (editor: Editor, mark: Mark) => Boolean(Editor.marks(editor)?.[mark]);
function toggleMark(editor: Editor, mark: Mark) {
  if (isMarkActive(editor, mark)) Editor.removeMark(editor, mark);
  else Editor.addMark(editor, mark, true);
}

function activeLink(editor: Editor) {
  const [entry] = Editor.nodes(editor, { match: (n) => isEl(n, "link") });
  return entry as NodeEntry<BlockElement> | undefined;
}

type LinkValues = { text: string; url: string; rel: string; target: string };

function upsertLink(editor: Editor, v: LinkValues) {
  const props = { url: v.url, ...(v.rel ? { rel: v.rel } : {}), ...(v.target ? { target: v.target } : {}) };
  const link = activeLink(editor);
  if (link) {
    Transforms.unsetNodes(editor, ["rel", "target"], { at: link[1] });
    Transforms.setNodes(editor, props, { at: link[1] });
    if (v.text && v.text !== Node.string(link[0])) Transforms.insertText(editor, v.text, { at: Editor.range(editor, link[1]) });
    return;
  }
  if (editor.selection && Range.isExpanded(editor.selection)) {
    Transforms.wrapNodes(editor, { type: "link", ...props, children: [] }, { split: true });
  } else {
    Transforms.insertNodes(editor, { type: "link", ...props, children: [{ type: "text", text: v.text || v.url }] });
  }
}

function withStrapi(editor: Editor): Editor {
  const { isInline, isVoid, normalizeNode, insertText, insertBreak } = editor;
  editor.isInline = (el) => el.type === "link" || isInline(el);
  editor.isVoid = (el) => el.type === "image" || isVoid(el);
  editor.normalizeNode = (entry) => {
    const [node, path] = entry;
    // Strapi's text leaves carry `type: "text"`; new ones Slate makes get it too.
    if (Text.isText(node) && node.type !== "text") {
      Transforms.setNodes(editor, { type: "text" }, { at: path });
      return;
    }
    normalizeNode(entry);
  };
  editor.insertText = (text) => {
    const { selection } = editor;
    if (text === " " && selection && Range.isCollapsed(selection)) {
      const entry = lowestBlock(editor);
      if (entry && entry[0].type === "paragraph") {
        const start = Editor.start(editor, entry[1]);
        const range = { anchor: selection.anchor, focus: start };
        const kind = SHORTCUTS[Editor.string(editor, range)];
        if (kind) {
          Transforms.select(editor, range);
          Transforms.delete(editor);
          setBlockType(editor, kind);
          return;
        }
      }
    }
    insertText(text);
  };
  editor.insertBreak = () => {
    const entry = lowestBlock(editor);
    if (entry) {
      const [block] = entry;
      if (block.type === "code") { editor.insertText("\n"); return; }
      if (block.type === "list-item" && Editor.isEmpty(editor, block)) { outdent(editor); return; }
      if (block.type === "heading" || block.type === "quote") {
        insertBreak();
        Transforms.unsetNodes(editor, "level", { match: (n) => isEl(n) && Editor.isBlock(editor, n) });
        Transforms.setNodes(editor, { type: "paragraph" }, { match: (n) => isEl(n) && Editor.isBlock(editor, n) });
        return;
      }
    }
    insertBreak();
  };
  return editor;
}

/* ---------- the component ---------- */

export function BlocksEditor({
  value, onChange, readOnly = false, label = "Content", error, required,
}: {
  value: string | null;
  onChange?: (json: string | null) => void;
  readOnly?: boolean;
  label?: string;
  error?: string | null;
  required?: boolean;
}) {
  const editor = useMemo(() => withStrapi(withHistory(withReact(createEditor()))), []);
  const initial = useMemo(() => parseBlocks(value), []); // eslint-disable-line react-hooks/exhaustive-deps
  const lastSeen = useRef(value);
  const [expanded, setExpanded] = useState(false);
  const [announce, setAnnounce] = useState("");

  // Someone else's save (or Use theirs) changes `value`: show it, unless it's what we sent.
  useEffect(() => {
    if (value === lastSeen.current) return;
    lastSeen.current = value;
    editor.children = parseBlocks(value);
    editor.selection = null;
    editor.onChange();
  }, [value, editor]);

  const handleChange = useCallback((v: Descendant[]) => {
    if (!onChange || !editor.operations.some((op) => op.type !== "set_selection")) return;
    const json = JSON.stringify(v);
    if (json === canonical(lastSeen.current)) return; // only normalised, not changed
    lastSeen.current = json;
    onChange(json);
  }, [editor, onChange]);

  const decorate = useCallback(([node, path]: NodeEntry): PrismRange[] => {
    const ranges: PrismRange[] = [];
    if (!isEl(node, "code") || node.children.length !== 1 || !Text.isText(node.children[0])) return ranges;
    const grammar = grammarOf(node.language);
    if (!grammar) return ranges;
    let offset = 0;
    const at = [...path, 0];
    const push = (t: string | Prism.Token, outer?: string) => {
      if (typeof t === "string") {
        if (outer) ranges.push({ anchor: { path: at, offset }, focus: { path: at, offset: offset + t.length }, prism: outer });
        offset += t.length;
        return;
      }
      const c = t.content;
      if (Array.isArray(c)) c.forEach((x) => push(x, t.type));
      else push(c as string | Prism.Token, t.type);
    };
    Prism.tokenize(node.children[0].text, grammar).forEach((t) => push(t));
    return ranges;
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    if (mod && !e.altKey) {
      const mark: Mark | null = e.shiftKey ? (key === "s" ? "strikethrough" : null)
        : key === "b" ? "bold" : key === "i" ? "italic" : key === "u" ? "underline" : key === "e" ? "code" : null;
      if (mark) { e.preventDefault(); toggleMark(editor, mark); return; }
    }
    if (e.key === "Tab" && !mod && listItemAbove(editor)) {
      e.preventDefault();
      if (e.shiftKey) outdent(editor); else indent(editor);
      return;
    }
    if (e.key === "Enter" && e.shiftKey) { e.preventDefault(); editor.insertText("\n"); return; }
    if (e.key === "Escape" && expanded) { e.preventDefault(); setExpanded(false); }
  };

  const shell = (
    <div
      className={`flex flex-col rounded border bg-neutral-0 ${error ? "border-red-600" : "border-neutral-200"} ${
        expanded ? "h-full" : ""
      }`}
    >
      <Slate editor={editor} initialValue={initial} onChange={handleChange}>
        {!readOnly && <Toolbar expanded={expanded} onExpand={() => setExpanded((x) => !x)} />}
        <BlockMover.Provider value={setAnnounce}>
          <Editable
            readOnly={readOnly}
            aria-label={label}
            decorate={decorate}
            renderElement={renderElement}
            renderLeaf={renderLeaf}
            onKeyDown={onKeyDown}
            spellCheck
            className={`prose-blocks overflow-auto px-4 py-3 pl-9 outline-none ${expanded ? "flex-1" : "max-h-[32rem] min-h-40"}`}
          />
        </BlockMover.Provider>
      </Slate>
      <span aria-live="polite" className="sr-only">{announce}</span>
    </div>
  );

  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-center gap-1 text-xs font-semibold text-neutral-800">
        {label}{required && <span className="text-red-600" aria-hidden>*</span>}
      </span>
      {expanded ? (
        <>
          <div className="min-h-40 rounded border border-dashed border-neutral-200 bg-neutral-100" />
          <div className="fixed inset-0 z-40 bg-neutral-900/30" onClick={() => setExpanded(false)} />
          <div role="dialog" aria-label={`${label} (expanded)`} className="fixed inset-8 z-50 flex flex-col">{shell}</div>
        </>
      ) : shell}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}

/* ---------- toolbar ---------- */

const BLOCK_OPTIONS: { value: BlockKind; label: string; disabled?: boolean }[] = [
  { value: "paragraph", label: "Text" },
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ value: `heading-${n}` as BlockKind, label: `Heading ${n}` })),
  { value: "quote", label: "Quote" },
  { value: "code", label: "Code block" },
  { value: "list-ordered", label: "Numbered list" },
  { value: "list-unordered", label: "Bulleted list" },
  { value: "image", label: "Image" },
];
const blockCollection = createListCollection({ items: BLOCK_OPTIONS, isItemDisabled: (i) => Boolean(i.disabled) });

const MARKS: { mark: Mark; label: string; keys: string; icon: typeof Bold }[] = [
  { mark: "bold", label: "Bold", keys: "⌘B", icon: Bold },
  { mark: "italic", label: "Italic", keys: "⌘I", icon: Italic },
  { mark: "underline", label: "Underline", keys: "⌘U", icon: Underline },
  { mark: "strikethrough", label: "Strikethrough", keys: "⌘⇧S", icon: Strikethrough },
  { mark: "code", label: "Inline code", keys: "⌘E", icon: Code },
];

/** Chunk 08: the Strapi file object of a chosen file, read once from the library. */
function useFileObject() {
  const db = useDb();
  return async (id: string) => {
    const f = await db.files.ref(id).load();
    return f ? strapiFile(f as unknown as FileRow) : null;
  };
}

function Toolbar({ expanded, onExpand }: { expanded: boolean; onExpand: () => void }) {
  const editor = useSlate();
  const [picking, setPicking] = useState(false);
  const fileObject = useFileObject();
  async function insertImage(id: string) {
    const image = await fileObject(id);
    if (!image) return;
    const at = lowestBlock(editor);
    const node = { type: "image", image, children: [{ type: "text", text: "" }] } as unknown as Descendant;
    if (at) Transforms.insertNodes(editor, node, { at: Path.next(at[1].slice(0, 1)) });
    else Transforms.insertNodes(editor, node);
  }
  const kind = currentKind(editor);
  const inList = Boolean(editor.selection && listItemAbove(editor));
  const btn = (active: boolean) =>
    `flex h-7 w-7 items-center justify-center rounded ${active ? "bg-primary-100 text-primary-600" : "text-neutral-600 hover:bg-neutral-150"}`;
  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-neutral-150 bg-neutral-100 px-2 py-1">
      {picking && (
        <MediaPicker title="Choose Image" accepts={["image"]} multiple={false} onClose={() => setPicking(false)}
          onChoose={(ids) => { setPicking(false); if (ids[0]) void insertImage(ids[0]); }} />
      )}
      <Select.Root
        collection={blockCollection}
        value={kind ? [kind] : []}
        onValueChange={(d) => {
          const v = d.value[0] as BlockKind | undefined;
          if (!v) return;
          if (v === "image") { setPicking(true); return; }
          ReactEditor.focus(editor);
          setBlockType(editor, v);
        }}
        positioning={{ sameWidth: false }}
      >
        <Select.Control>
          <Select.Trigger aria-label="Block type" className="flex w-40 items-center gap-2 rounded border border-neutral-200 bg-neutral-0 px-2 py-1 text-xs text-neutral-800 hover:border-neutral-500">
            <Select.ValueText placeholder="Select a block" className="flex-1 text-left" />
            <ChevronDown size={12} className="text-neutral-500" />
          </Select.Trigger>
        </Select.Control>
        <Portal>
          <Select.Positioner>
            <Select.Content className="z-[60] min-w-56 rounded border border-neutral-150 bg-neutral-0 py-1 text-sm shadow-lg outline-none">
              {BLOCK_OPTIONS.map((o) => (
                <Select.Item key={o.value} item={o} className="flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 data-[disabled]:cursor-not-allowed data-[disabled]:text-neutral-500 data-[highlighted]:bg-primary-100">
                  <Select.ItemText>{o.label}</Select.ItemText>
                  <Select.ItemIndicator><Check size={14} className="text-primary-600" /></Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Positioner>
        </Portal>
      </Select.Root>
      <span className="mx-1 h-5 w-px bg-neutral-200" />
      {MARKS.map(({ mark, label, keys, icon: Icon }) => (
        <Tip key={mark} label={`${label} (${keys})`}>
          <button
            type="button"
            aria-label={label}
            aria-pressed={isMarkActive(editor, mark)}
            onMouseDown={(e) => { e.preventDefault(); toggleMark(editor, mark); }}
            className={btn(isMarkActive(editor, mark))}
          >
            <Icon size={14} />
          </button>
        </Tip>
      ))}
      <LinkButton />
      {inList && (
        <>
          <span className="mx-1 h-5 w-px bg-neutral-200" />
          <Tip label="Indent (Tab)">
            <button type="button" aria-label="Indent" onMouseDown={(e) => { e.preventDefault(); indent(editor); }} className={btn(false)}>
              <IndentIncrease size={14} />
            </button>
          </Tip>
          <Tip label="Outdent (⇧Tab)">
            <button type="button" aria-label="Outdent" onMouseDown={(e) => { e.preventDefault(); outdent(editor); }} className={btn(false)}>
              <IndentDecrease size={14} />
            </button>
          </Tip>
        </>
      )}
      <div className="flex-1" />
      <Tip label={expanded ? "Collapse (Esc)" : "Expand"}>
        <button type="button" aria-label={expanded ? "Collapse" : "Expand"} onClick={onExpand} className={btn(false)}>
          {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
      </Tip>
    </div>
  );
}

function LinkButton() {
  const editor = useSlate();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState<LinkValues>({ text: "", url: "", rel: "", target: "" });
  const link = editor.selection ? activeLink(editor) : undefined;

  function openWith() {
    const l = editor.selection ? activeLink(editor) : undefined;
    const selected = editor.selection && Range.isExpanded(editor.selection) ? Editor.string(editor, editor.selection) : "";
    setV(l
      ? { text: Node.string(l[0]), url: l[0].url ?? "", rel: l[0].rel ?? "", target: l[0].target ?? "" }
      : { text: selected, url: "", rel: "", target: "" });
    setOpen(true);
  }
  const field = "w-full rounded border border-neutral-200 px-2 py-1 text-sm outline-none focus:border-primary-600";
  return (
    <Popover.Root open={open} onOpenChange={(d) => (d.open ? openWith() : setOpen(false))} positioning={{ placement: "bottom-start" }}>
      <Tip label="Link">
        <Popover.Trigger
          aria-label="Link"
          onMouseDown={(e) => e.preventDefault()}
          className={`flex h-7 w-7 items-center justify-center rounded ${link ? "bg-primary-100 text-primary-600" : "text-neutral-600 hover:bg-neutral-150"}`}
        >
          <LinkIcon size={14} />
        </Popover.Trigger>
      </Tip>
      <Portal>
        <Popover.Positioner>
          <Popover.Content className="z-50 flex w-80 flex-col gap-2 rounded-md border border-neutral-150 bg-neutral-0 p-3 shadow-lg outline-none">
            <label className="text-xs font-semibold text-neutral-800">Text
              <input value={v.text} onChange={(e) => setV({ ...v, text: e.target.value })} className={field} />
            </label>
            <label className="text-xs font-semibold text-neutral-800">Link
              <input value={v.url} placeholder="Paste link" onChange={(e) => setV({ ...v, url: e.target.value })} className={field} />
            </label>
            <label className="text-xs font-semibold text-neutral-800">Rel (optional)
              <input value={v.rel} onChange={(e) => setV({ ...v, rel: e.target.value })} className={field} />
            </label>
            <label className="text-xs font-semibold text-neutral-800">Target (optional)
              <input value={v.target} placeholder="_blank" onChange={(e) => setV({ ...v, target: e.target.value })} className={field} />
            </label>
            <div className="mt-1 flex justify-end gap-2">
              {link && (
                <button type="button" onClick={() => { Transforms.unwrapNodes(editor, { match: (n) => isEl(n, "link") }); setOpen(false); }} className="mr-auto text-xs font-semibold text-red-600 hover:underline">
                  Remove
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} className="rounded border border-neutral-200 px-3 py-1 text-xs font-semibold">Cancel</button>
              <button
                type="button"
                disabled={!v.url.trim()}
                onClick={() => { ReactEditor.focus(editor); upsertLink(editor, { ...v, url: v.url.trim() }); setOpen(false); }}
                className="rounded bg-primary-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

/* ---------- elements and leaves ---------- */

const BlockMover = createContext<(msg: string) => void>(() => {});

function renderElement(props: RenderElementProps) {
  return <ElementView {...props} />;
}

function ElementView({ attributes, children, element }: RenderElementProps) {
  const editor = useSlateStatic();
  const readOnly = useReadOnly();
  const path = ReactEditor.findPath(editor, element);
  const inner = elementBody(element, attributes, children);
  if (path.length !== 1 || element.type === "link") return inner;
  return (
    <BlockFrame index={path[0] ?? 0} readOnly={readOnly}>{inner}</BlockFrame>
  );
}

/** A top-level block with its drag handle: drag it, or focus it and press ↑/↓ to move the block. */
function BlockFrame({ index, readOnly, children }: { index: number; readOnly: boolean; children: ReactNode }) {
  const editor = useSlateStatic();
  const say = useContext(BlockMover);
  const [over, setOver] = useState(false);
  function move(to: number) {
    const count = editor.children.length;
    if (to < 0 || to >= count) return;
    Transforms.moveNodes(editor, { at: [index], to: [to] });
    say(`Moved ${to < index ? "up" : "down"}: block ${to + 1} of ${count}`);
    requestAnimationFrame(() => {
      const el = ReactEditor.toDOMNode(editor, editor).querySelector<HTMLElement>(`[data-block-handle="${to}"]`);
      el?.focus();
    });
  }
  return (
    <div
      className={`group relative ${over ? "shadow-[0_-2px_0_0_var(--color-primary-600)]" : ""}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("application/x-contrapi-block")) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        const from = e.dataTransfer.getData("application/x-contrapi-block");
        setOver(false);
        if (from === "") return;
        e.preventDefault();
        e.stopPropagation();
        const f = Number(from);
        if (f !== index) {
          Transforms.moveNodes(editor, { at: [f], to: [index] });
          say(`Moved block ${f + 1} to ${index + 1}`);
        }
      }}
    >
      {!readOnly && (
        <button
          type="button"
          contentEditable={false}
          draggable
          data-block-handle={index}
          aria-label={`Drag block ${index + 1}; with it focused, ↑ and ↓ move the block`}
          title="Drag to move; or focus and press ↑ / ↓"
          onDragStart={(e) => { e.dataTransfer.setData("application/x-contrapi-block", String(index)); e.dataTransfer.effectAllowed = "move"; }}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") { e.preventDefault(); move(index - 1); }
            if (e.key === "ArrowDown") { e.preventDefault(); move(index + 1); }
          }}
          className="absolute top-1 -left-7 flex h-5 w-5 cursor-grab items-center justify-center rounded text-neutral-500 opacity-0 select-none group-hover:opacity-100 hover:bg-neutral-150 focus:opacity-100 focus:outline-2 focus:outline-primary-600"
        >
          <GripVertical size={14} />
        </button>
      )}
      {children}
    </div>
  );
}

const HEADING = ["", "text-3xl", "text-2xl", "text-xl", "text-lg", "text-base", "text-sm"];

function elementBody(element: BlockElement, attributes: RenderElementProps["attributes"], children: ReactNode) {
  switch (element.type) {
    case "heading": {
      const level = Math.min(6, Math.max(1, element.level ?? 1));
      const Tag = `h${level}` as "h1";
      return <Tag {...attributes} className={`my-2 font-semibold text-neutral-800 ${HEADING[level]}`}>{children}</Tag>;
    }
    case "quote":
      return <blockquote {...attributes} className="my-2 border-l-4 border-neutral-200 pl-3 text-neutral-600 italic">{children}</blockquote>;
    case "code":
      return <CodeBlock element={element} attributes={attributes}>{children}</CodeBlock>;
    case "list":
      return element.format === "ordered"
        ? <ol {...attributes} className="my-2 list-decimal pl-6">{children}</ol>
        : <ul {...attributes} className="my-2 list-disc pl-6">{children}</ul>;
    case "list-item":
      return <li {...attributes}>{children}</li>;
    case "link":
      return (
        <a {...attributes} href={element.url} title={element.url} className="text-primary-600 underline" onClick={(e) => e.preventDefault()}>
          {children}
        </a>
      );
    case "image":
      return <ImageBlock element={element} attributes={attributes}>{children}</ImageBlock>;
    default:
      return <p {...attributes} className="my-2 leading-relaxed">{children}</p>;
  }
}

function CodeBlock({ element, attributes, children }: { element: BlockElement; attributes: RenderElementProps["attributes"]; children: ReactNode }) {
  const editor = useSlateStatic();
  const readOnly = useReadOnly();
  return (
    <div {...attributes} className="relative my-2">
      <div contentEditable={false} className="absolute top-1 right-1 select-none">
        <select
          aria-label="Code language"
          disabled={readOnly}
          value={element.language ?? "plaintext"}
          onChange={(e) => Transforms.setNodes(editor, { language: e.target.value }, { at: ReactEditor.findPath(editor, element) })}
          className="rounded border border-neutral-200 bg-neutral-0 px-1 py-0.5 text-[11px] text-neutral-600"
        >
          {CODE_LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
        </select>
      </div>
      <pre className="overflow-x-auto rounded bg-neutral-900 px-3 pt-7 pb-3 font-mono text-xs leading-relaxed text-neutral-100">
        <code>{children}</code>
      </pre>
    </div>
  );
}

function ImageBlock({ element, attributes, children }: { element: BlockElement; attributes: RenderElementProps["attributes"]; children: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const editor = useSlateStatic();
  const readOnly = useReadOnly();
  const [picking, setPicking] = useState(false);
  const fileObject = useFileObject();
  async function replace(id: string) {
    const image = await fileObject(id);
    if (!image) return;
    setFailed(false);
    Transforms.setNodes(editor, { image } as Partial<BlockElement>, { at: ReactEditor.findPath(editor, element) });
  }
  const img = element.image ?? {};
  const alt = (img.alternativeText as string | null) ?? (img.name as string | undefined) ?? "Image";
  return (
    <div {...attributes} className="my-2">
      <div contentEditable={false} className="flex items-center gap-3 rounded border border-neutral-150 bg-neutral-100 p-2">
        {img.url && !failed ? (
          <img src={String(img.url)} alt={alt} onError={() => setFailed(true)} className="h-16 w-24 rounded object-cover" />
        ) : (
          <span className="flex h-16 w-24 items-center justify-center rounded bg-neutral-150 text-neutral-500"><ImageOff size={18} /></span>
        )}
        <span className="min-w-0 text-xs text-neutral-600">
          <span className="block truncate font-semibold text-neutral-800">{alt}</span>
          {img.id === undefined || img.id === null ? "Not matched to a library file yet" : `${String(img.ext ?? "").replace(".", "").toUpperCase()} · ${img.width ?? "?"}×${img.height ?? "?"}`}
        </span>
        {!readOnly && (
          <span className="ml-auto flex shrink-0 gap-1">
            <button type="button" onClick={() => setPicking(true)} className="rounded border border-neutral-200 bg-neutral-0 px-2 py-0.5 text-xs font-semibold text-neutral-800 hover:border-neutral-500">Replace</button>
            <button type="button" onClick={() => Transforms.removeNodes(editor, { at: ReactEditor.findPath(editor, element) })} className="rounded border border-neutral-200 bg-neutral-0 px-2 py-0.5 text-xs font-semibold text-neutral-800 hover:border-red-600 hover:text-red-600">Remove</button>
          </span>
        )}
      </div>
      {picking && (
        <MediaPicker title="Choose Image" accepts={["image"]} multiple={false} onClose={() => setPicking(false)}
          onChoose={(ids) => { setPicking(false); if (ids[0]) void replace(ids[0]); }} />
      )}
      {children}
    </div>
  );
}

function renderLeaf({ attributes, children, leaf }: RenderLeafProps) {
  let c = children;
  if (leaf.bold) c = <strong>{c}</strong>;
  if (leaf.italic) c = <em>{c}</em>;
  if (leaf.underline) c = <u>{c}</u>;
  if (leaf.strikethrough) c = <s>{c}</s>;
  if (leaf.code) c = <code className="rounded bg-neutral-150 px-1 font-mono text-[0.85em]">{c}</code>;
  return <span {...attributes} className={leaf.prism ? `token ${leaf.prism}` : undefined}>{c}</span>;
}

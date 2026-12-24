/** The content types the Content Manager shows: menu names, list columns, defaults. */

export type ColumnFormat = "text" | "money" | "bool" | "relative";

export type ListColumn = {
  name: string;
  label: string;
  format?: ColumnFormat;
  /** false: the header doesn't sort (relation columns, as in Strapi) */
  sortable?: boolean;
  /**
   * Chunk 03 (relation-field.md "Lists"): a count of related entries ("3 categories"), a button
   * whose popover reads the row's `relation` (link rows, by `sort`) on open; each names its
   * entry by `title` and `document` and opens it as `target`.
   */
  count?: { relation: string; sort: string; title: string; document: string; target: string; one: string; many: string };
};

/**
 * One cell of the edit form's layout (Strapi's `layouts.edit`): an editable field, whose label
 * and rules come from the server (`describe_fields`), or a placeholder for a field a later
 * chunk brings (relations 03, media 08, components 04, dynamic zones 05). `size` is in twelfths.
 */
export type LayoutCell =
  | { name: string; size: number }
  | { name: string; size: number; placeholder: "relation" | "media" | "component" | "dynamic_zone"; label: string };

export type ContentType = {
  /** table key, used in URLs */
  key: string;
  /** API entity name */
  entity: string;
  displayName: string;
  kind: "collection" | "single";
  draftAndPublish: boolean;
  localized: boolean;
  titleColumn: string;
  /** list columns after the title column (no id, no relations/media yet) */
  columns: ListColumn[];
  defaultSort: { column: string; direction: "asc" | "desc" };
  /** every scalar field, for the read-only details view */
  fields: ListColumn[];
  /** the edit form, row by row */
  edit: LayoutCell[][];
};

const rel = (name: string, label: string, size = 6): LayoutCell => ({ name, size, placeholder: "relation", label });
const media = (name: string, label: string, size = 6): LayoutCell => ({ name, size, placeholder: "media", label });
const comp = (name: string, label: string, size = 12): LayoutCell => ({ name, size, placeholder: "component", label });
const zone: LayoutCell = { name: "dynamic_zone", size: 12, placeholder: "dynamic_zone", label: "Dynamic zone" };
const f = (name: string, size = 6): LayoutCell => ({ name, size });

/** Edit layouts per type (agents/chunks/02-edit-view/notes/edit-form.md). */
const EDIT: Record<string, LayoutCell[][]> = {
  article: [[f("title"), f("slug")], [f("description"), rel("categories", "Categories")], [f("content", 12)],
    [f("image_id")], [zone], [comp("seo", "SEO")]],
  blog_page: [[f("heading"), f("sub_heading")], [zone], [comp("seo", "SEO")]],
  category: [[f("name"), rel("product", "Product")], [rel("articles", "Articles")]],
  faq: [[f("question"), f("answer")]],
  global: [[comp("navbar", "Navbar")], [comp("footer", "Footer")], [comp("seo", "SEO")],
    [f("admin_title"), f("add_to_cart")], [f("your_cart"), f("buy_now")]],
  logo: [[f("image_id"), f("company")]],
  page: [[f("slug")], [zone], [comp("seo", "SEO")]],
  plan: [[f("name"), f("price", 4)], [comp("perks", "Perks")], [rel("product", "Product"), f("sub_text")],
    [f("featured", 4)], [comp("cta", "CTA")], [comp("additional_perks", "Additional perks")]],
  product_page: [[f("heading"), f("sub_heading")], [zone], [f("featured_heading"), f("featured_sub_heading")],
    [f("popular_heading"), f("popular_sub_heading")], [comp("seo", "SEO")]],
  product: [[f("name"), f("slug")], [f("description"), f("price", 4)], [comp("perks", "Perks")],
    [rel("plans", "Plans"), f("featured", 4)], [media("images", "Images", 12)], [rel("categories", "Categories")], [zone]],
  redirection: [[f("source"), f("destination")]],
  testimonial: [[f("text")], [comp("user", "User")]],
};

const created: ListColumn = { name: "created_at", label: "Created", format: "relative" };

const BASE_TYPES: Omit<ContentType, "edit">[] = [
  {
    key: "article", entity: "articles", displayName: "Articles", kind: "collection",
    draftAndPublish: true, localized: true, titleColumn: "title",
    columns: [{ name: "categories_count", label: "Categories", sortable: false, count: {
      relation: "categories", sort: "position", title: "category.name", document: "category_document_id", target: "category", one: "category", many: "categories",
    } }],
    defaultSort: { column: "title", direction: "asc" },
    fields: [
      { name: "title", label: "Title" }, { name: "description", label: "Description" }, { name: "slug", label: "Slug" },
    ],
  },
  {
    key: "category", entity: "categories", displayName: "Categories", kind: "collection",
    draftAndPublish: false, localized: true, titleColumn: "name",
    columns: [
      { name: "product.name", label: "Product", sortable: false },
      { name: "articles_count", label: "Articles", sortable: false, count: {
        relation: "articles", sort: "article_position", title: "article.title", document: "article.document_id", target: "article", one: "article", many: "articles",
      } },
    ],
    defaultSort: { column: "name", direction: "asc" },
    fields: [{ name: "name", label: "Name" }],
  },
  {
    key: "faq", entity: "faqs", displayName: "FAQ", kind: "collection",
    draftAndPublish: false, localized: true, titleColumn: "question",
    columns: [{ name: "answer", label: "Answer" }],
    defaultSort: { column: "question", direction: "asc" },
    fields: [{ name: "question", label: "Question" }, { name: "answer", label: "Answer" }],
  },
  {
    key: "logo", entity: "logos", displayName: "Logos", kind: "collection",
    draftAndPublish: false, localized: false, titleColumn: "company",
    columns: [],
    defaultSort: { column: "company", direction: "asc" },
    fields: [{ name: "company", label: "Company" }],
  },
  {
    key: "page", entity: "pages", displayName: "Pages", kind: "collection",
    draftAndPublish: true, localized: true, titleColumn: "slug",
    columns: [],
    defaultSort: { column: "slug", direction: "asc" },
    fields: [{ name: "slug", label: "Slug" }],
  },
  {
    key: "plan", entity: "plans", displayName: "Plans", kind: "collection",
    draftAndPublish: true, localized: true, titleColumn: "name",
    columns: [{ name: "price", label: "Price", format: "money" }, { name: "product.name", label: "Product", sortable: false }],
    defaultSort: { column: "name", direction: "asc" },
    fields: [
      { name: "name", label: "Name" }, { name: "price", label: "Price", format: "money" },
      { name: "sub_text", label: "Sub text" }, { name: "featured", label: "Featured", format: "bool" },
    ],
  },
  {
    key: "product", entity: "products", displayName: "Products", kind: "collection",
    draftAndPublish: true, localized: true, titleColumn: "name",
    columns: [{ name: "price", label: "Price", format: "money" }, { name: "description", label: "Description" }],
    defaultSort: { column: "name", direction: "asc" },
    fields: [
      { name: "name", label: "Name" }, { name: "price", label: "Price", format: "money" },
      { name: "description", label: "Description" }, { name: "slug", label: "Slug" },
      { name: "featured", label: "Featured", format: "bool" },
    ],
  },
  {
    key: "redirection", entity: "redirections", displayName: "Redirection", kind: "collection",
    draftAndPublish: true, localized: false, titleColumn: "source",
    columns: [{ name: "destination", label: "Destination" }, created],
    defaultSort: { column: "source", direction: "asc" },
    fields: [{ name: "source", label: "Source" }, { name: "destination", label: "Destination" }],
  },
  {
    key: "testimonial", entity: "testimonials", displayName: "Testimonials", kind: "collection",
    draftAndPublish: true, localized: true, titleColumn: "text",
    columns: [created],
    defaultSort: { column: "text", direction: "asc" },
    fields: [{ name: "text", label: "Text" }],
  },
  {
    key: "blog_page", entity: "blog_page", displayName: "/blog", kind: "single",
    draftAndPublish: false, localized: true, titleColumn: "heading",
    columns: [],
    defaultSort: { column: "heading", direction: "asc" },
    fields: [{ name: "heading", label: "Heading" }, { name: "sub_heading", label: "Sub heading" }],
  },
  {
    key: "product_page", entity: "product_page", displayName: "/products", kind: "single",
    draftAndPublish: false, localized: true, titleColumn: "heading",
    columns: [],
    defaultSort: { column: "heading", direction: "asc" },
    fields: [
      { name: "heading", label: "Heading" }, { name: "sub_heading", label: "Sub heading" },
      { name: "featured_heading", label: "Featured heading" }, { name: "featured_sub_heading", label: "Featured sub heading" },
      { name: "popular_heading", label: "Popular heading" }, { name: "popular_sub_heading", label: "Popular sub heading" },
    ],
  },
  {
    key: "global", entity: "global", displayName: "Global", kind: "single",
    draftAndPublish: true, localized: true, titleColumn: "admin_title",
    columns: [],
    defaultSort: { column: "admin_title", direction: "asc" },
    fields: [
      { name: "admin_title", label: "Admin title" }, { name: "add_to_cart", label: "Add to cart" },
      { name: "your_cart", label: "Your cart" }, { name: "buy_now", label: "Buy now" },
    ],
  },
];

export const CONTENT_TYPES: ContentType[] = BASE_TYPES.map((t) => ({ ...t, edit: EDIT[t.key] ?? [] }));

export const COLLECTION_TYPES = CONTENT_TYPES.filter((t) => t.kind === "collection").sort((a, b) =>
  a.displayName.localeCompare(b.displayName),
);
export const SINGLE_TYPES = CONTENT_TYPES.filter((t) => t.kind === "single").sort((a, b) =>
  a.displayName.localeCompare(b.displayName),
);

export const findType = (key: string | undefined) => CONTENT_TYPES.find((t) => t.key === key);

export const typePath = (t: ContentType, locale: string) =>
  `/content-manager/${t.kind === "collection" ? "collection-types" : "single-types"}/${t.key}${
    t.localized ? `?locale=${locale}` : ""
  }`;

/** The edit view of an entry; `list` is the list's query (locale, sort, filters, page), kept
 *  so Back, next and previous follow the same list; `pos` the entry's place in it. */
export function editPath(t: ContentType, documentId: string, locale: string, list?: string, pos?: number) {
  const q = new URLSearchParams();
  if (t.localized) q.set("locale", locale);
  if (list !== undefined) q.set("list", list);
  if (pos !== undefined) q.set("pos", String(pos));
  const qs = q.toString();
  return t.kind === "single"
    ? `/content-manager/single-types/${t.key}${qs ? `?${qs}` : ""}`
    : `/content-manager/collection-types/${t.key}/${documentId}${qs ? `?${qs}` : ""}`;
}

export function createPath(t: ContentType, locale: string, list?: string) {
  const q = new URLSearchParams();
  if (t.localized) q.set("locale", locale);
  if (list !== undefined) q.set("list", list);
  const qs = q.toString();
  return `/content-manager/collection-types/${t.key}/create${qs ? `?${qs}` : ""}`;
}

/** Back to the list, with the query it had. */
export function listPath(t: ContentType, locale: string, list?: string | null) {
  if (list) return `/content-manager/collection-types/${t.key}?${list}`;
  return typePath(t, locale);
}

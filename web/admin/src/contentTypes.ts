/** The content types the Content Manager shows: menu names, list columns, defaults. */

export type ColumnFormat = "text" | "money" | "bool" | "relative";

export type ListColumn = {
  name: string;
  label: string;
  format?: ColumnFormat;
};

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
};

const created: ListColumn = { name: "created_at", label: "Created", format: "relative" };

export const CONTENT_TYPES: ContentType[] = [
  {
    key: "article", entity: "articles", displayName: "Articles", kind: "collection",
    draftAndPublish: true, localized: true, titleColumn: "title",
    columns: [],
    defaultSort: { column: "title", direction: "asc" },
    fields: [
      { name: "title", label: "Title" }, { name: "description", label: "Description" }, { name: "slug", label: "Slug" },
    ],
  },
  {
    key: "category", entity: "categories", displayName: "Categories", kind: "collection",
    draftAndPublish: false, localized: true, titleColumn: "name",
    columns: [],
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
    columns: [{ name: "price", label: "Price", format: "money" }],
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

export const LOCALES = [
  { code: "en", name: "English", isDefault: true },
  { code: "fr", name: "French", isDefault: false },
];

export const localeName = (code: string) => LOCALES.find((l) => l.code === code)?.name ?? code;

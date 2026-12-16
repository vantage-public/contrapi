PRAGMA foreign_keys = ON;

-- Admin people (the session identity) and their sessions.
CREATE TABLE IF NOT EXISTS admin_user (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  role          TEXT NOT NULL DEFAULT 'author' CHECK (role IN ('super_admin', 'editor', 'author')),
  active        BOOLEAN NOT NULL DEFAULT 1
);

-- id is the SHA-256 of the token; the row keeps only the hash.
CREATE TABLE IF NOT EXISTS admin_session (
  id          TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES admin_user(id) ON DELETE CASCADE,
  user_name   TEXT,
  role        TEXT,
  expires_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '+12 hours'))
);

-- Content types. Every table: one row per document x locale x status
-- (published_at NULL = draft row). See agents/chunks/01-content-lists/notes/content-model.md.

CREATE TABLE IF NOT EXISTS article (
  id INTEGER PRIMARY KEY,
  document_id TEXT NOT NULL,
  locale TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  created_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  updated_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  title TEXT,
  description TEXT,
  slug TEXT,
  content TEXT
);

CREATE TABLE IF NOT EXISTS blog_page (
  id INTEGER PRIMARY KEY,
  document_id TEXT NOT NULL,
  locale TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  created_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  updated_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  heading TEXT,
  sub_heading TEXT
);

CREATE TABLE IF NOT EXISTS category (
  id INTEGER PRIMARY KEY,
  document_id TEXT NOT NULL,
  locale TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  created_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  updated_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  name TEXT
);

CREATE TABLE IF NOT EXISTS faq (
  id INTEGER PRIMARY KEY,
  document_id TEXT NOT NULL,
  locale TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  created_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  updated_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  question TEXT,
  answer TEXT
);

CREATE TABLE IF NOT EXISTS global (
  id INTEGER PRIMARY KEY,
  document_id TEXT NOT NULL,
  locale TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  created_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  updated_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  admin_title TEXT,
  add_to_cart TEXT,
  your_cart TEXT,
  buy_now TEXT
);

CREATE TABLE IF NOT EXISTS logo (
  id INTEGER PRIMARY KEY,
  document_id TEXT NOT NULL,
  locale TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  created_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  updated_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  company TEXT
);

CREATE TABLE IF NOT EXISTS page (
  id INTEGER PRIMARY KEY,
  document_id TEXT NOT NULL,
  locale TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  created_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  updated_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  slug TEXT
);

CREATE TABLE IF NOT EXISTS plan (
  id INTEGER PRIMARY KEY,
  document_id TEXT NOT NULL,
  locale TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  created_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  updated_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  name TEXT,
  price INTEGER,
  sub_text TEXT,
  featured BOOLEAN DEFAULT 0
);

CREATE TABLE IF NOT EXISTS product_page (
  id INTEGER PRIMARY KEY,
  document_id TEXT NOT NULL,
  locale TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  created_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  updated_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  heading TEXT,
  sub_heading TEXT,
  featured_heading TEXT,
  featured_sub_heading TEXT,
  popular_heading TEXT,
  popular_sub_heading TEXT
);

CREATE TABLE IF NOT EXISTS product (
  id INTEGER PRIMARY KEY,
  document_id TEXT NOT NULL,
  locale TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  created_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  updated_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  name TEXT,
  price INTEGER,
  description TEXT,
  slug TEXT,
  featured BOOLEAN DEFAULT 0
);

CREATE TABLE IF NOT EXISTS redirection (
  id INTEGER PRIMARY KEY,
  document_id TEXT NOT NULL,
  locale TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  created_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  updated_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  source TEXT,
  destination TEXT
);

CREATE TABLE IF NOT EXISTS testimonial (
  id INTEGER PRIMARY KEY,
  document_id TEXT NOT NULL,
  locale TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000000Z','now')),
  created_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  updated_by_id INTEGER REFERENCES admin_user(id) ON DELETE SET NULL,
  text TEXT
);

-- One draft and one published row per document and locale; list reads by locale and status.
CREATE UNIQUE INDEX IF NOT EXISTS article_doc_locale_status ON article(document_id, coalesce(locale, ''), published_at IS NULL);
CREATE INDEX IF NOT EXISTS article_locale_status ON article(locale, published_at);
CREATE UNIQUE INDEX IF NOT EXISTS article_slug_draft ON article(slug, coalesce(locale, '')) WHERE published_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS blog_page_doc_locale_status ON blog_page(document_id, coalesce(locale, ''), published_at IS NULL);
CREATE INDEX IF NOT EXISTS blog_page_locale_status ON blog_page(locale, published_at);
CREATE UNIQUE INDEX IF NOT EXISTS category_doc_locale_status ON category(document_id, coalesce(locale, ''), published_at IS NULL);
CREATE INDEX IF NOT EXISTS category_locale_status ON category(locale, published_at);
CREATE UNIQUE INDEX IF NOT EXISTS faq_doc_locale_status ON faq(document_id, coalesce(locale, ''), published_at IS NULL);
CREATE INDEX IF NOT EXISTS faq_locale_status ON faq(locale, published_at);
CREATE UNIQUE INDEX IF NOT EXISTS global_doc_locale_status ON global(document_id, coalesce(locale, ''), published_at IS NULL);
CREATE INDEX IF NOT EXISTS global_locale_status ON global(locale, published_at);
CREATE UNIQUE INDEX IF NOT EXISTS logo_doc_locale_status ON logo(document_id, coalesce(locale, ''), published_at IS NULL);
CREATE INDEX IF NOT EXISTS logo_locale_status ON logo(locale, published_at);
CREATE UNIQUE INDEX IF NOT EXISTS page_doc_locale_status ON page(document_id, coalesce(locale, ''), published_at IS NULL);
CREATE INDEX IF NOT EXISTS page_locale_status ON page(locale, published_at);
CREATE UNIQUE INDEX IF NOT EXISTS page_slug_draft ON page(slug, coalesce(locale, '')) WHERE published_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS plan_doc_locale_status ON plan(document_id, coalesce(locale, ''), published_at IS NULL);
CREATE INDEX IF NOT EXISTS plan_locale_status ON plan(locale, published_at);
CREATE UNIQUE INDEX IF NOT EXISTS product_page_doc_locale_status ON product_page(document_id, coalesce(locale, ''), published_at IS NULL);
CREATE INDEX IF NOT EXISTS product_page_locale_status ON product_page(locale, published_at);
CREATE UNIQUE INDEX IF NOT EXISTS product_doc_locale_status ON product(document_id, coalesce(locale, ''), published_at IS NULL);
CREATE INDEX IF NOT EXISTS product_locale_status ON product(locale, published_at);
CREATE UNIQUE INDEX IF NOT EXISTS product_slug_draft ON product(slug, coalesce(locale, '')) WHERE published_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS redirection_doc_locale_status ON redirection(document_id, coalesce(locale, ''), published_at IS NULL);
CREATE INDEX IF NOT EXISTS redirection_locale_status ON redirection(locale, published_at);
CREATE UNIQUE INDEX IF NOT EXISTS testimonial_doc_locale_status ON testimonial(document_id, coalesce(locale, ''), published_at IS NULL);
CREATE INDEX IF NOT EXISTS testimonial_locale_status ON testimonial(locale, published_at);

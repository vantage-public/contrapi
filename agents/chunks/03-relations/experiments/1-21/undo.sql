-- Removes every 03 / Vantage 1.21 key experiment from the local database.
DROP TABLE IF EXISTS zz_article_category;
ALTER TABLE plan DROP COLUMN IF EXISTS zz_product_document_id, DROP COLUMN IF EXISTS zz_is_list_row;
ALTER TABLE category DROP COLUMN IF EXISTS zz_product_document_id, DROP COLUMN IF EXISTS zz_is_list_row;
ALTER TABLE product DROP COLUMN IF EXISTS zz_is_list_row;
ALTER TABLE article DROP COLUMN IF EXISTS zz_is_list_row;

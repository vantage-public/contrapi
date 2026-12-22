-- E2: a stored version key kept honest by a CHECK (throwaway; undo.sql drops it)
ALTER TABLE plan ADD COLUMN IF NOT EXISTS zz_is_list_row boolean;
UPDATE plan SET zz_is_list_row = (published_at IS NULL);
ALTER TABLE plan ALTER COLUMN zz_is_list_row SET NOT NULL, ADD CONSTRAINT zz_plan_ilr CHECK (zz_is_list_row = (published_at IS NULL));
ALTER TABLE product ADD COLUMN IF NOT EXISTS zz_is_list_row boolean;
UPDATE product SET zz_is_list_row = (published_at IS NULL);
ALTER TABLE product ALTER COLUMN zz_is_list_row SET NOT NULL, ADD CONSTRAINT zz_product_ilr CHECK (zz_is_list_row = (published_at IS NULL));
ALTER TABLE article ADD COLUMN IF NOT EXISTS zz_is_list_row boolean;
UPDATE article SET zz_is_list_row = (published_at IS NULL);
ALTER TABLE article ALTER COLUMN zz_is_list_row SET NOT NULL, ADD CONSTRAINT zz_article_ilr CHECK (zz_is_list_row = (published_at IS NULL));
ALTER TABLE category ADD COLUMN IF NOT EXISTS zz_is_list_row boolean NOT NULL DEFAULT true;
ALTER TABLE category ADD CONSTRAINT zz_category_ilr CHECK (zz_is_list_row);

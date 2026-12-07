-- 016_category_images.sql — Menu category photos for Swiggy/Zomato-style menu & home cards.
ALTER TABLE menu_categories ADD COLUMN IF NOT EXISTS image_url VARCHAR(500);

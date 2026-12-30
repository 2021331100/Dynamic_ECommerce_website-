-- Prices up to 99,999,999.99 (the old limit was 99,999.99).
ALTER TABLE products ALTER COLUMN price TYPE DECIMAL(10,2);

-- Deleting a product must not erase it from past orders. Order lines keep their own title, price and image.
ALTER TABLE order_items ALTER COLUMN product_id DROP NOT NULL;
ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_product_id_fkey;
ALTER TABLE order_items ADD CONSTRAINT order_items_product_id_fkey
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;

-- Deleting an admin must not delete the products that admin created.
ALTER TABLE products ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_created_by_fkey;
ALTER TABLE products ADD CONSTRAINT products_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

-- Lets the API reject sessions issued before a password change.
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

-- Older orders stored the tax rate (0.18) instead of the tax amount.
UPDATE orders
SET tax_price = ROUND((total_price - shipping_price) * 0.18 / 1.18, 2)
WHERE tax_price = 0.18;

CREATE UNIQUE INDEX IF NOT EXISTS reviews_product_user_key ON reviews (product_id, user_id);
CREATE INDEX IF NOT EXISTS orders_buyer_created_idx ON orders (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_paid_at_idx ON orders (paid_at) WHERE paid_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (order_id);
CREATE INDEX IF NOT EXISTS order_items_product_idx ON order_items (product_id);
CREATE INDEX IF NOT EXISTS payments_pending_idx ON payments (created_at) WHERE payment_status = 'Pending';
CREATE INDEX IF NOT EXISTS products_created_idx ON products (created_at DESC);

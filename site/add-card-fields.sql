-- Adds the card's fields (src/card.ts) to a database made before them. Run once, then never again:
-- SQLite has no "ADD COLUMN IF NOT EXISTS", so a second run fails with "duplicate column name: fields",
-- which changes nothing. A database made from schema.sql since then has the column already.
--   wrangler.cmd d1 execute bootcamp-site --remote --file=add-card-fields.sql
ALTER TABLE cards ADD COLUMN fields TEXT;

-- D-R213 (CH-0449): a curriculum lesson can be an interactive activity hosted
-- elsewhere — a link the learner opens in a new tab. Additive: one enum value,
-- no row changes. (The value is not used inside this migration: PostgreSQL
-- forbids using a value added in the same transaction.)
ALTER TYPE "learning_item_kind" ADD VALUE 'interactive';

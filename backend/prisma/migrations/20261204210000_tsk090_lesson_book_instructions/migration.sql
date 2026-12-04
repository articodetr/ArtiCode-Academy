-- TSK-090 (local, provisional — roadmap §4u): the teacher's instructions for reading a lesson's book part
-- («اقرأ الصفحات ثم أجب…»). Additive: one nullable column; every existing row stays without instructions.
ALTER TABLE "learning_item_books" ADD COLUMN "instructions" VARCHAR(1000);

-- NULL-safe: a stored value is never blank.
ALTER TABLE "learning_item_books" ADD CONSTRAINT "ck_learning_item_books_instructions"
    CHECK ("instructions" IS NULL OR length(btrim("instructions")) > 0);

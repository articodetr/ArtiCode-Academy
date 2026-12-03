-- CreateEnum
CREATE TYPE "library_book_status" AS ENUM ('draft', 'published', 'archived');

-- CreateTable
CREATE TABLE "library_books" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "title" JSONB NOT NULL,
    "part" SMALLINT,
    "edition" VARCHAR(100),
    "curriculum" VARCHAR(100),
    "source_name" VARCHAR(200),
    "source_url" TEXT,
    "file_url" TEXT,
    "page_count" SMALLINT,
    "rights_note" TEXT,
    "notes" TEXT,
    "status" "library_book_status" NOT NULL DEFAULT 'draft',
    "import_key" VARCHAR(80),
    "published_at" TIMESTAMPTZ(6),
    "published_by" UUID,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "library_books_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "library_book_links" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "book_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "grade_id" UUID NOT NULL,
    "section_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "library_book_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_item_books" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "syllabus_item_id" UUID NOT NULL,
    "book_id" UUID NOT NULL,
    "unit" VARCHAR(200),
    "page_from" SMALLINT,
    "page_to" SMALLINT,
    "visible_to_learners" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "learning_item_books_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_library_books_import_key" ON "library_books"("import_key");

-- CreateIndex
CREATE INDEX "library_books_published_by_idx" ON "library_books"("published_by");

-- CreateIndex
CREATE INDEX "library_books_created_by_idx" ON "library_books"("created_by");

-- CreateIndex
CREATE INDEX "library_book_links_subject_id_grade_id_idx" ON "library_book_links"("subject_id", "grade_id");

-- CreateIndex
CREATE INDEX "library_book_links_grade_id_idx" ON "library_book_links"("grade_id");

-- CreateIndex
CREATE INDEX "library_book_links_section_id_grade_id_idx" ON "library_book_links"("section_id", "grade_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_library_book_links_target" ON "library_book_links"("book_id", "subject_id", "grade_id", "section_id");

-- CreateIndex
CREATE INDEX "learning_item_books_book_id_idx" ON "learning_item_books"("book_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_learning_item_books_item_order" ON "learning_item_books"("syllabus_item_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "uq_school_sections_id_grade" ON "school_sections"("id", "grade_id");

-- AddForeignKey
ALTER TABLE "library_books" ADD CONSTRAINT "library_books_published_by_fkey" FOREIGN KEY ("published_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_books" ADD CONSTRAINT "library_books_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_book_links" ADD CONSTRAINT "library_book_links_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "library_books"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_book_links" ADD CONSTRAINT "library_book_links_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_book_links" ADD CONSTRAINT "library_book_links_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "school_grades"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_book_links" ADD CONSTRAINT "library_book_links_section_id_grade_id_fkey" FOREIGN KEY ("section_id", "grade_id") REFERENCES "school_sections"("id", "grade_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_item_books" ADD CONSTRAINT "learning_item_books_syllabus_item_id_fkey" FOREIGN KEY ("syllabus_item_id") REFERENCES "course_syllabus_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_item_books" ADD CONSTRAINT "learning_item_books_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "library_books"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- MOD-22 — hand-written (Prisma cannot express them). Every CHECK is written
-- so that it can never evaluate to NULL (a NULL CHECK lets the row through).
-- ---------------------------------------------------------------------------

-- A book is linked once to a subject of a grade (section_id NULL = every
-- section of the grade), and once to each of its sections: the Prisma unique
-- index becomes NULLS NOT DISTINCT (same name).
DROP INDEX "uq_library_book_links_target";
CREATE UNIQUE INDEX "uq_library_book_links_target"
    ON "library_book_links" ("book_id", "subject_id", "grade_id", "section_id") NULLS NOT DISTINCT;

-- library_books
ALTER TABLE "library_books" ADD CONSTRAINT "ck_library_books_title"
    CHECK (jsonb_typeof("title") = 'object' AND COALESCE(btrim("title" ->> 'ar'), '') <> '');
ALTER TABLE "library_books" ADD CONSTRAINT "ck_library_books_part"
    CHECK ("part" IS NULL OR "part" BETWEEN 1 AND 20);
ALTER TABLE "library_books" ADD CONSTRAINT "ck_library_books_page_count"
    CHECK ("page_count" IS NULL OR "page_count" BETWEEN 1 AND 5000);
ALTER TABLE "library_books" ADD CONSTRAINT "ck_library_books_urls"
    CHECK (("source_url" IS NULL OR ("source_url" ~ '^https://[^[:space:]]+$' AND char_length("source_url") <= 2048))
       AND ("file_url" IS NULL OR ("file_url" ~ '^https://[^[:space:]]+$' AND char_length("file_url") <= 2048)));
ALTER TABLE "library_books" ADD CONSTRAINT "ck_library_books_labels"
    CHECK (("edition" IS NULL OR ("edition" = btrim("edition") AND "edition" <> ''))
       AND ("curriculum" IS NULL OR ("curriculum" = btrim("curriculum") AND "curriculum" <> ''))
       AND ("source_name" IS NULL OR ("source_name" = btrim("source_name") AND "source_name" <> '')));
ALTER TABLE "library_books" ADD CONSTRAINT "ck_library_books_notes"
    CHECK (("rights_note" IS NULL OR char_length("rights_note") BETWEEN 1 AND 2000)
       AND ("notes" IS NULL OR char_length("notes") BETWEEN 1 AND 2000));
-- published_at is set exactly while the book is published (D-R183).
ALTER TABLE "library_books" ADD CONSTRAINT "ck_library_books_published_at"
    CHECK (("status" = 'published') = ("published_at" IS NOT NULL));
-- A published book can be opened: it names its file or at least its source page.
ALTER TABLE "library_books" ADD CONSTRAINT "ck_library_books_published_source"
    CHECK ("status" <> 'published' OR "file_url" IS NOT NULL OR "source_url" IS NOT NULL);
ALTER TABLE "library_books" ADD CONSTRAINT "ck_library_books_import_key"
    CHECK ("import_key" IS NULL OR "import_key" ~ '^[a-z0-9][a-z0-9-]*$');

-- learning_item_books
ALTER TABLE "learning_item_books" ADD CONSTRAINT "ck_learning_item_books_pages"
    CHECK (("page_from" IS NULL OR "page_from" BETWEEN 1 AND 5000)
       AND ("page_to" IS NULL OR ("page_from" IS NOT NULL AND "page_to" BETWEEN "page_from" AND 5000)));
ALTER TABLE "learning_item_books" ADD CONSTRAINT "ck_learning_item_books_unit"
    CHECK ("unit" IS NULL OR ("unit" = btrim("unit") AND "unit" <> ''));
ALTER TABLE "learning_item_books" ADD CONSTRAINT "ck_learning_item_books_sort_order"
    CHECK ("sort_order" BETWEEN 0 AND 99);

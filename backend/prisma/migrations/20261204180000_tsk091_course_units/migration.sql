-- AlterTable
ALTER TABLE "course_syllabus_items" ADD COLUMN     "unit_id" UUID;

-- CreateTable
CREATE TABLE "course_units" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "course_id" UUID NOT NULL,
    "section_id" UUID NOT NULL,
    "sort_order" SMALLINT NOT NULL,
    "title" JSONB NOT NULL,
    "description" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "course_units_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "course_units_course_id_idx" ON "course_units"("course_id");

-- CreateIndex
CREATE INDEX "course_units_section_id_course_id_idx" ON "course_units"("section_id", "course_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_course_units_section_order" ON "course_units"("section_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "uq_course_sections_id_course" ON "course_sections"("id", "course_id");

-- CreateIndex
CREATE INDEX "course_syllabus_items_unit_id_idx" ON "course_syllabus_items"("unit_id");

-- AddForeignKey
ALTER TABLE "course_syllabus_items" ADD CONSTRAINT "course_syllabus_items_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "course_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_units" ADD CONSTRAINT "course_units_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_units" ADD CONSTRAINT "course_units_section_id_course_id_fkey" FOREIGN KEY ("section_id", "course_id") REFERENCES "course_sections"("id", "course_id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Hand-written (TSK-091, local): what Prisma cannot express. Every CHECK is
-- written so that it cannot evaluate to NULL (a NULL CHECK lets the row through).
-- Additive only: course_syllabus_items.unit_id is a new nullable column, so every
-- existing lesson keeps its level and position and simply has no unit.
-- ---------------------------------------------------------------------------

-- The unit order swaps inside one transaction, like the level order (ADR-046):
-- the Prisma unique index becomes a deferrable constraint of the same name.
DROP INDEX "uq_course_units_section_order";
ALTER TABLE "course_units" ADD CONSTRAINT "uq_course_units_section_order"
    UNIQUE ("section_id", "sort_order") DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE "course_units" ADD CONSTRAINT "ck_course_units_sort_order_nonnegative"
    CHECK ("sort_order" >= 0);
ALTER TABLE "course_units" ADD CONSTRAINT "ck_course_units_title_localized"
    CHECK (jsonb_typeof("title") = 'object' AND "title" ? 'ar');
ALTER TABLE "course_units" ADD CONSTRAINT "ck_course_units_description_localized"
    CHECK ("description" IS NULL OR (jsonb_typeof("description") = 'object' AND "description" ? 'ar'));

-- A lesson in a unit is in a level (the unit's — kept equal by the service, which
-- writes the whole curriculum in one transaction under the course-row lock).
ALTER TABLE "course_syllabus_items" ADD CONSTRAINT "ck_course_syllabus_items_unit_in_level"
    CHECK ("unit_id" IS NULL OR "section_id" IS NOT NULL);

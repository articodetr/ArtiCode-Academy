-- CreateEnum
CREATE TYPE "section_membership_end" AS ENUM ('transferred', 'removed');

-- AlterTable
ALTER TABLE "subjects" ADD COLUMN     "description" JSONB;

-- CreateTable
CREATE TABLE "school_grades" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "name" JSONB NOT NULL,
    "description" JSONB,
    "sort_order" SMALLINT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_grades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_sections" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "grade_id" UUID NOT NULL,
    "name" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "section_students" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "section_id" UUID NOT NULL,
    "student_user_id" UUID NOT NULL,
    "joined_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMPTZ(6),
    "end_reason" "section_membership_end",
    "transferred_to_id" UUID,
    "added_by" UUID,
    "ended_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "section_students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "section_subjects" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "section_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "section_subjects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "school_grades_created_by_idx" ON "school_grades"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "uq_school_grades_sort_order" ON "school_grades"("sort_order");

-- CreateIndex
CREATE INDEX "school_sections_grade_id_idx" ON "school_sections"("grade_id");

-- CreateIndex
CREATE INDEX "school_sections_created_by_idx" ON "school_sections"("created_by");

-- CreateIndex
CREATE INDEX "section_students_section_id_idx" ON "section_students"("section_id");

-- CreateIndex
CREATE INDEX "section_students_student_user_id_idx" ON "section_students"("student_user_id");

-- CreateIndex
CREATE INDEX "section_students_transferred_to_id_idx" ON "section_students"("transferred_to_id");

-- CreateIndex
CREATE INDEX "section_students_added_by_idx" ON "section_students"("added_by");

-- CreateIndex
CREATE INDEX "section_students_ended_by_idx" ON "section_students"("ended_by");

-- CreateIndex
CREATE UNIQUE INDEX "section_subjects_course_id_key" ON "section_subjects"("course_id");

-- CreateIndex
CREATE UNIQUE INDEX "section_subjects_class_id_key" ON "section_subjects"("class_id");

-- CreateIndex
CREATE INDEX "section_subjects_subject_id_idx" ON "section_subjects"("subject_id");

-- CreateIndex
CREATE INDEX "section_subjects_class_id_course_id_idx" ON "section_subjects"("class_id", "course_id");

-- CreateIndex
CREATE INDEX "section_subjects_created_by_idx" ON "section_subjects"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "uq_section_subjects_section_subject" ON "section_subjects"("section_id", "subject_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_classes_id_course" ON "classes"("id", "course_id");

-- AddForeignKey
ALTER TABLE "school_grades" ADD CONSTRAINT "school_grades_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_sections" ADD CONSTRAINT "school_sections_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "school_grades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_sections" ADD CONSTRAINT "school_sections_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_students" ADD CONSTRAINT "section_students_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "school_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_students" ADD CONSTRAINT "section_students_transferred_to_id_fkey" FOREIGN KEY ("transferred_to_id") REFERENCES "school_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_students" ADD CONSTRAINT "section_students_student_user_id_fkey" FOREIGN KEY ("student_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_students" ADD CONSTRAINT "section_students_added_by_fkey" FOREIGN KEY ("added_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_students" ADD CONSTRAINT "section_students_ended_by_fkey" FOREIGN KEY ("ended_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_subjects" ADD CONSTRAINT "section_subjects_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "school_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_subjects" ADD CONSTRAINT "section_subjects_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_subjects" ADD CONSTRAINT "section_subjects_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_subjects" ADD CONSTRAINT "section_subjects_class_id_course_id_fkey" FOREIGN KEY ("class_id", "course_id") REFERENCES "classes"("id", "course_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_subjects" ADD CONSTRAINT "section_subjects_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written (MOD-21): what Prisma cannot express. Every CHECK is written
-- so that it cannot evaluate to NULL (a NULL CHECK lets the row through), and
-- none compares two instants that different clocks may have written.
-- ---------------------------------------------------------------------------

-- A move swaps two sort_order values inside one transaction (as for levels,
-- subjects and courses, ADR-046): the order unique becomes a DEFERRABLE
-- constraint with the same name. It cannot be an ON CONFLICT arbiter.
DROP INDEX "uq_school_grades_sort_order";
ALTER TABLE "school_grades" ADD CONSTRAINT "uq_school_grades_sort_order"
    UNIQUE ("sort_order") DEFERRABLE INITIALLY DEFERRED;

-- subjects
ALTER TABLE "subjects" ADD CONSTRAINT "ck_subjects_description_localized"
    CHECK ("description" IS NULL OR (jsonb_typeof("description") = 'object' AND "description" ? 'ar'));

-- school_grades: two grades never share an Arabic name.
ALTER TABLE "school_grades" ADD CONSTRAINT "ck_school_grades_name_localized"
    CHECK (jsonb_typeof("name") = 'object' AND btrim(COALESCE("name" ->> 'ar', '')) <> '');
ALTER TABLE "school_grades" ADD CONSTRAINT "ck_school_grades_description_localized"
    CHECK ("description" IS NULL OR (jsonb_typeof("description") = 'object' AND "description" ? 'ar'));
ALTER TABLE "school_grades" ADD CONSTRAINT "ck_school_grades_sort_order_nonnegative"
    CHECK ("sort_order" >= 0);
CREATE UNIQUE INDEX "uq_school_grades_name"
    ON "school_grades" (btrim("name" ->> 'ar'));

-- school_sections: two sections of one grade never share an Arabic name.
ALTER TABLE "school_sections" ADD CONSTRAINT "ck_school_sections_name_localized"
    CHECK (jsonb_typeof("name") = 'object' AND btrim(COALESCE("name" ->> 'ar', '')) <> '');
CREATE UNIQUE INDEX "uq_school_sections_grade_name"
    ON "school_sections" ("grade_id", btrim("name" ->> 'ar'));

-- section_students: an ended membership says why, a transfer (and only a
-- transfer) names where to — never the section it left. One open membership
-- per student.
ALTER TABLE "section_students" ADD CONSTRAINT "ck_section_students_end_together"
    CHECK (("left_at" IS NULL) = ("end_reason" IS NULL));
ALTER TABLE "section_students" ADD CONSTRAINT "ck_section_students_transfer_target"
    CHECK ((COALESCE("end_reason"::text, '') = 'transferred') = ("transferred_to_id" IS NOT NULL)
           AND ("transferred_to_id" IS NULL OR "transferred_to_id" <> "section_id"));
ALTER TABLE "section_students" ADD CONSTRAINT "ck_section_students_ended_by"
    CHECK ("ended_by" IS NULL OR "left_at" IS NOT NULL);
CREATE UNIQUE INDEX "uq_section_students_open"
    ON "section_students" ("student_user_id") WHERE "left_at" IS NULL;

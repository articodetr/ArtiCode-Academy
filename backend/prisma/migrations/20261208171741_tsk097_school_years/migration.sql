-- CreateEnum
CREATE TYPE "section_membership_status" AS ENUM ('active', 'waiting');

-- CreateEnum
CREATE TYPE "school_year_result" AS ENUM ('promoted', 'repeated', 'completed');

-- AlterEnum
ALTER TYPE "section_membership_end" ADD VALUE 'promoted';

-- AlterTable
ALTER TABLE "school_grades" ADD COLUMN     "fee_plan_id" UUID;

-- AlterTable
ALTER TABLE "section_students" ADD COLUMN     "invoice_id" UUID,
ADD COLUMN     "status" "section_membership_status" NOT NULL DEFAULT 'active';

-- CreateTable
CREATE TABLE "school_year_closings" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "section_id" UUID NOT NULL,
    "grade_id" UUID NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "closed_by" UUID,
    "closed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_year_closings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_year_records" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "closing_id" UUID NOT NULL,
    "student_user_id" UUID NOT NULL,
    "result" "school_year_result" NOT NULL,
    "average" DECIMAL(5,2),
    "subjects" JSONB NOT NULL,
    "to_section_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_year_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_year_classes" (
    "closing_id" UUID NOT NULL,
    "section_subject_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,

    CONSTRAINT "school_year_classes_pkey" PRIMARY KEY ("closing_id","section_subject_id")
);

-- CreateIndex
CREATE INDEX "school_year_closings_grade_id_idx" ON "school_year_closings"("grade_id");

-- CreateIndex
CREATE INDEX "school_year_closings_closed_by_idx" ON "school_year_closings"("closed_by");

-- CreateIndex
CREATE UNIQUE INDEX "uq_school_year_closings_section_name" ON "school_year_closings"("section_id", "name");

-- CreateIndex
CREATE INDEX "school_year_records_student_user_id_idx" ON "school_year_records"("student_user_id");

-- CreateIndex
CREATE INDEX "school_year_records_to_section_id_idx" ON "school_year_records"("to_section_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_school_year_records_closing_student" ON "school_year_records"("closing_id", "student_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "school_year_classes_class_id_key" ON "school_year_classes"("class_id");

-- CreateIndex
CREATE INDEX "school_year_classes_section_subject_id_idx" ON "school_year_classes"("section_subject_id");

-- CreateIndex
CREATE INDEX "school_grades_fee_plan_id_idx" ON "school_grades"("fee_plan_id");

-- CreateIndex
CREATE INDEX "section_students_invoice_id_idx" ON "section_students"("invoice_id");

-- CreateIndex
CREATE INDEX "section_students_status_idx" ON "section_students"("status");

-- AddForeignKey
ALTER TABLE "school_grades" ADD CONSTRAINT "school_grades_fee_plan_id_fkey" FOREIGN KEY ("fee_plan_id") REFERENCES "fee_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_students" ADD CONSTRAINT "section_students_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_year_closings" ADD CONSTRAINT "school_year_closings_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "school_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_year_closings" ADD CONSTRAINT "school_year_closings_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "school_grades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_year_closings" ADD CONSTRAINT "school_year_closings_closed_by_fkey" FOREIGN KEY ("closed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_year_records" ADD CONSTRAINT "school_year_records_closing_id_fkey" FOREIGN KEY ("closing_id") REFERENCES "school_year_closings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_year_records" ADD CONSTRAINT "school_year_records_student_user_id_fkey" FOREIGN KEY ("student_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_year_records" ADD CONSTRAINT "school_year_records_to_section_id_fkey" FOREIGN KEY ("to_section_id") REFERENCES "school_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_year_classes" ADD CONSTRAINT "school_year_classes_closing_id_fkey" FOREIGN KEY ("closing_id") REFERENCES "school_year_closings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_year_classes" ADD CONSTRAINT "school_year_classes_section_subject_id_fkey" FOREIGN KEY ("section_subject_id") REFERENCES "section_subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_year_classes" ADD CONSTRAINT "school_year_classes_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "classes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- TSK-097 (roadmap §4w) — hand-written. Every CHECK is NULL-safe; the new enum
-- value 'promoted' is only ever compared as text (PostgreSQL forbids using a
-- value added in the same transaction).
-- ---------------------------------------------------------------------------

-- section_students: a transfer or a promotion (and only those) names where to;
-- only an open membership waits for activation.
ALTER TABLE "section_students" DROP CONSTRAINT "ck_section_students_transfer_target";
ALTER TABLE "section_students" ADD CONSTRAINT "ck_section_students_transfer_target"
    CHECK ((COALESCE("end_reason"::text, '') IN ('transferred', 'promoted')) = ("transferred_to_id" IS NOT NULL)
           AND ("transferred_to_id" IS NULL OR "transferred_to_id" <> "section_id"));
ALTER TABLE "section_students" ADD CONSTRAINT "ck_section_students_waiting_open"
    CHECK ("status" = 'active' OR "left_at" IS NULL);

-- school_year_closings: a trimmed, non-empty name.
ALTER TABLE "school_year_closings" ADD CONSTRAINT "ck_school_year_closings_name"
    CHECK (btrim("name") = "name" AND char_length("name") BETWEEN 1 AND 40);

-- school_year_records: an average in 0..100, a subjects array, a target
-- section exactly for a promotion.
ALTER TABLE "school_year_records" ADD CONSTRAINT "ck_school_year_records_average"
    CHECK ("average" IS NULL OR ("average" >= 0 AND "average" <= 100));
ALTER TABLE "school_year_records" ADD CONSTRAINT "ck_school_year_records_subjects_array"
    CHECK (jsonb_typeof("subjects") = 'array');
ALTER TABLE "school_year_records" ADD CONSTRAINT "ck_school_year_records_to_section"
    CHECK (("result" = 'promoted') = ("to_section_id" IS NOT NULL));

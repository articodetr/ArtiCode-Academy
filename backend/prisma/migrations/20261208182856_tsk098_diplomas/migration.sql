-- CreateEnum
CREATE TYPE "diploma_status" AS ENUM ('draft', 'published', 'archived');

-- CreateEnum
CREATE TYPE "diploma_enrollment_status" AS ENUM ('pending', 'active', 'completed', 'withdrawn', 'cancelled');

-- AlterTable
ALTER TABLE "certificates" ADD COLUMN     "diploma_enrollment_id" UUID,
ALTER COLUMN "enrollment_id" DROP NOT NULL,
ALTER COLUMN "class_id" DROP NOT NULL,
ALTER COLUMN "course_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "diplomas" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "code" VARCHAR(32) NOT NULL,
    "name" JSONB NOT NULL,
    "description" JSONB,
    "cover_image_url" TEXT,
    "sequential" BOOLEAN NOT NULL DEFAULT false,
    "enrollment_fee_plan_id" UUID,
    "status" "diploma_status" NOT NULL DEFAULT 'draft',
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diplomas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diploma_courses" (
    "diploma_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL,

    CONSTRAINT "diploma_courses_pkey" PRIMARY KEY ("diploma_id","course_id")
);

-- CreateTable
CREATE TABLE "diploma_batches" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "diploma_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "starts_on" DATE NOT NULL,
    "capacity" INTEGER,
    "status" "class_status" NOT NULL DEFAULT 'planned',
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diploma_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diploma_batch_classes" (
    "batch_id" UUID NOT NULL,
    "diploma_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,

    CONSTRAINT "diploma_batch_classes_pkey" PRIMARY KEY ("batch_id","course_id")
);

-- CreateTable
CREATE TABLE "diploma_enrollments" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "batch_id" UUID NOT NULL,
    "diploma_id" UUID NOT NULL,
    "student_user_id" UUID NOT NULL,
    "status" "diploma_enrollment_status" NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activated_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "withdrawn_at" TIMESTAMPTZ(6),
    "withdrawal_reason" TEXT,
    "rejected_at" TIMESTAMPTZ(6),
    "rejected_by" UUID,
    "rejection_reason" TEXT,
    "invoice_id" UUID,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diploma_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "diplomas_code_key" ON "diplomas"("code");

-- CreateIndex
CREATE INDEX "diplomas_status_idx" ON "diplomas"("status");

-- CreateIndex
CREATE INDEX "diplomas_enrollment_fee_plan_id_idx" ON "diplomas"("enrollment_fee_plan_id");

-- CreateIndex
CREATE INDEX "diplomas_created_by_idx" ON "diplomas"("created_by");

-- CreateIndex
CREATE INDEX "diploma_courses_course_id_idx" ON "diploma_courses"("course_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_diploma_courses_position" ON "diploma_courses"("diploma_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "diploma_batches_code_key" ON "diploma_batches"("code");

-- CreateIndex
CREATE INDEX "diploma_batches_diploma_id_idx" ON "diploma_batches"("diploma_id");

-- CreateIndex
CREATE INDEX "diploma_batches_status_idx" ON "diploma_batches"("status");

-- CreateIndex
CREATE INDEX "diploma_batches_created_by_idx" ON "diploma_batches"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "uq_diploma_batches_id_diploma" ON "diploma_batches"("id", "diploma_id");

-- CreateIndex
CREATE UNIQUE INDEX "diploma_batch_classes_class_id_key" ON "diploma_batch_classes"("class_id");

-- CreateIndex
CREATE INDEX "diploma_batch_classes_diploma_id_course_id_idx" ON "diploma_batch_classes"("diploma_id", "course_id");

-- CreateIndex
CREATE INDEX "diploma_batch_classes_class_id_course_id_idx" ON "diploma_batch_classes"("class_id", "course_id");

-- CreateIndex
CREATE INDEX "diploma_enrollments_batch_id_diploma_id_idx" ON "diploma_enrollments"("batch_id", "diploma_id");

-- CreateIndex
CREATE INDEX "diploma_enrollments_diploma_id_idx" ON "diploma_enrollments"("diploma_id");

-- CreateIndex
CREATE INDEX "diploma_enrollments_student_user_id_idx" ON "diploma_enrollments"("student_user_id");

-- CreateIndex
CREATE INDEX "diploma_enrollments_status_idx" ON "diploma_enrollments"("status");

-- CreateIndex
CREATE INDEX "diploma_enrollments_invoice_id_idx" ON "diploma_enrollments"("invoice_id");

-- CreateIndex
CREATE INDEX "diploma_enrollments_rejected_by_idx" ON "diploma_enrollments"("rejected_by");

-- CreateIndex
CREATE INDEX "diploma_enrollments_created_by_idx" ON "diploma_enrollments"("created_by");

-- CreateIndex
CREATE INDEX "certificates_diploma_enrollment_id_idx" ON "certificates"("diploma_enrollment_id");

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_diploma_enrollment_id_fkey" FOREIGN KEY ("diploma_enrollment_id") REFERENCES "diploma_enrollments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diplomas" ADD CONSTRAINT "diplomas_enrollment_fee_plan_id_fkey" FOREIGN KEY ("enrollment_fee_plan_id") REFERENCES "fee_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diplomas" ADD CONSTRAINT "diplomas_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diploma_courses" ADD CONSTRAINT "diploma_courses_diploma_id_fkey" FOREIGN KEY ("diploma_id") REFERENCES "diplomas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diploma_courses" ADD CONSTRAINT "diploma_courses_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diploma_batches" ADD CONSTRAINT "diploma_batches_diploma_id_fkey" FOREIGN KEY ("diploma_id") REFERENCES "diplomas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diploma_batches" ADD CONSTRAINT "diploma_batches_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diploma_batch_classes" ADD CONSTRAINT "diploma_batch_classes_batch_id_diploma_id_fkey" FOREIGN KEY ("batch_id", "diploma_id") REFERENCES "diploma_batches"("id", "diploma_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diploma_batch_classes" ADD CONSTRAINT "diploma_batch_classes_diploma_id_course_id_fkey" FOREIGN KEY ("diploma_id", "course_id") REFERENCES "diploma_courses"("diploma_id", "course_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diploma_batch_classes" ADD CONSTRAINT "diploma_batch_classes_class_id_course_id_fkey" FOREIGN KEY ("class_id", "course_id") REFERENCES "classes"("id", "course_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diploma_enrollments" ADD CONSTRAINT "diploma_enrollments_batch_id_diploma_id_fkey" FOREIGN KEY ("batch_id", "diploma_id") REFERENCES "diploma_batches"("id", "diploma_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diploma_enrollments" ADD CONSTRAINT "diploma_enrollments_student_user_id_fkey" FOREIGN KEY ("student_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diploma_enrollments" ADD CONSTRAINT "diploma_enrollments_rejected_by_fkey" FOREIGN KEY ("rejected_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diploma_enrollments" ADD CONSTRAINT "diploma_enrollments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diploma_enrollments" ADD CONSTRAINT "diploma_enrollments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written (TSK-098, roadmap §4x): constraints Prisma cannot express. Every CHECK is NULL-safe — a CHECK that
-- evaluates to NULL lets the row through — and none compares two instants written by different clocks.
-- ---------------------------------------------------------------------------

-- A course's place in its diploma. Deferred like uq_levels_sort_order (ADR-046): a reorder swaps two places inside
-- one transaction. A deferrable constraint is never an ON CONFLICT arbiter.
DROP INDEX "uq_diploma_courses_position";
ALTER TABLE "diploma_courses" ADD CONSTRAINT "uq_diploma_courses_position"
    UNIQUE ("diploma_id", "position") DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE "diploma_courses" ADD CONSTRAINT "ck_diploma_courses_position_positive" CHECK ("position" > 0);

-- Diplomas: a localized name with Arabic, a trimmed code, an https cover or none.
ALTER TABLE "diplomas" ADD CONSTRAINT "ck_diplomas_name_localized"
    CHECK (jsonb_typeof("name") = 'object' AND "name" ? 'ar');
ALTER TABLE "diplomas" ADD CONSTRAINT "ck_diplomas_description_localized"
    CHECK ("description" IS NULL OR (jsonb_typeof("description") = 'object' AND "description" ? 'ar'));
ALTER TABLE "diplomas" ADD CONSTRAINT "ck_diplomas_code_trimmed"
    CHECK (char_length("code") > 0 AND "code" = btrim("code"));

-- Batches: a trimmed name and code, a positive seat limit or none.
ALTER TABLE "diploma_batches" ADD CONSTRAINT "ck_diploma_batches_name"
    CHECK (char_length(btrim("name")) BETWEEN 1 AND 120 AND "name" = btrim("name"));
ALTER TABLE "diploma_batches" ADD CONSTRAINT "ck_diploma_batches_code_trimmed"
    CHECK (char_length("code") > 0 AND "code" = btrim("code"));
ALTER TABLE "diploma_batches" ADD CONSTRAINT "ck_diploma_batches_capacity"
    CHECK ("capacity" IS NULL OR "capacity" > 0);

-- Diploma enrollments: each lifecycle instant belongs to its status, a rejection states its reason, a withdrawal
-- reason only with a withdrawal (D-R231, D-R237).
ALTER TABLE "diploma_enrollments" ADD CONSTRAINT "ck_diploma_enrollments_activated"
    CHECK ("status" NOT IN ('active', 'completed') OR "activated_at" IS NOT NULL);
ALTER TABLE "diploma_enrollments" ADD CONSTRAINT "ck_diploma_enrollments_completed"
    CHECK (("status" = 'completed') = ("completed_at" IS NOT NULL));
ALTER TABLE "diploma_enrollments" ADD CONSTRAINT "ck_diploma_enrollments_withdrawn"
    CHECK (("status" = 'withdrawn') = ("withdrawn_at" IS NOT NULL));
ALTER TABLE "diploma_enrollments" ADD CONSTRAINT "ck_diploma_enrollments_withdrawal_reason"
    CHECK ("withdrawal_reason" IS NULL OR ("withdrawn_at" IS NOT NULL AND char_length(btrim("withdrawal_reason")) BETWEEN 1 AND 500));
ALTER TABLE "diploma_enrollments" ADD CONSTRAINT "ck_diploma_enrollments_rejected_cancelled"
    CHECK ("rejected_at" IS NULL OR "status" = 'cancelled');
ALTER TABLE "diploma_enrollments" ADD CONSTRAINT "ck_diploma_enrollments_rejection_reason"
    CHECK (("rejected_at" IS NULL) = ("rejection_reason" IS NULL));
ALTER TABLE "diploma_enrollments" ADD CONSTRAINT "ck_diploma_enrollments_rejection_reason_text"
    CHECK ("rejection_reason" IS NULL OR char_length(btrim("rejection_reason")) BETWEEN 1 AND 500);

-- D-R237: one open (pending or active) enrollment per student and diploma; a later batch after a withdrawal is fine.
CREATE UNIQUE INDEX "uq_diploma_enrollments_open" ON "diploma_enrollments" ("diploma_id", "student_user_id")
    WHERE "status" IN ('pending', 'active');

-- Certificates (D-R234): a course certificate names its enrollment, class and course; a diploma certificate names
-- its diploma enrollment and none of those. Every existing row is a course certificate.
ALTER TABLE "certificates" ADD CONSTRAINT "ck_certificates_subject"
    CHECK (
        ("diploma_enrollment_id" IS NULL AND "enrollment_id" IS NOT NULL AND "class_id" IS NOT NULL AND "course_id" IS NOT NULL)
        OR ("diploma_enrollment_id" IS NOT NULL AND "enrollment_id" IS NULL AND "class_id" IS NULL AND "course_id" IS NULL)
    );
-- One issued certificate per diploma enrollment (like uq_certificates_enrollment_issued for a course).
CREATE UNIQUE INDEX "uq_certificates_diploma_enrollment_issued" ON "certificates" ("diploma_enrollment_id")
    WHERE "status" = 'issued' AND "diploma_enrollment_id" IS NOT NULL;

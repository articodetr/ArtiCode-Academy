-- CreateEnum
CREATE TYPE "recitation_status" AS ENUM ('submitted', 'reviewed', 'returned');

-- CreateEnum
CREATE TYPE "recitation_rating" AS ENUM ('excellent', 'very_good', 'good', 'needs_redo');

-- AlterTable
ALTER TABLE "course_syllabus_items" ADD COLUMN     "accepts_recitation" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "lesson_recitations" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "syllabus_item_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "class_id" UUID NOT NULL,
    "student_user_id" UUID NOT NULL,
    "status" "recitation_status" NOT NULL,
    "content_type" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "duration_seconds" SMALLINT NOT NULL,
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rating" "recitation_rating",
    "comment" VARCHAR(1000),
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_recitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lesson_recitations_syllabus_item_id_course_id_idx" ON "lesson_recitations"("syllabus_item_id", "course_id");

-- CreateIndex
CREATE INDEX "lesson_recitations_class_id_status_submitted_at_idx" ON "lesson_recitations"("class_id", "status", "submitted_at");

-- CreateIndex
CREATE INDEX "lesson_recitations_student_user_id_syllabus_item_id_submitt_idx" ON "lesson_recitations"("student_user_id", "syllabus_item_id", "submitted_at" DESC);

-- CreateIndex
CREATE INDEX "lesson_recitations_reviewed_by_idx" ON "lesson_recitations"("reviewed_by");

-- AddForeignKey
ALTER TABLE "lesson_recitations" ADD CONSTRAINT "lesson_recitations_syllabus_item_id_course_id_fkey" FOREIGN KEY ("syllabus_item_id", "course_id") REFERENCES "course_syllabus_items"("id", "course_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_recitations" ADD CONSTRAINT "lesson_recitations_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_recitations" ADD CONSTRAINT "lesson_recitations_student_user_id_fkey" FOREIGN KEY ("student_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_recitations" ADD CONSTRAINT "lesson_recitations_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written (TSK-094 — the learner's recorded recitation). Additive only:
-- one new column with a constant default (every existing lesson accepts no
-- recitation) and one new table nothing reads before the code that uses it is
-- deployed. Every CHECK is NULL-safe: a nullable column is tested with
-- IS NULL / IS NOT NULL first, so none can evaluate to NULL.
-- ---------------------------------------------------------------------------
-- The recorder's format: what a browser's MediaRecorder writes (WebM, Ogg,
-- MP4/M4A) or a file the learner chose (MP3, WAV).
ALTER TABLE "lesson_recitations" ADD CONSTRAINT "ck_lesson_recitations_content_type"
    CHECK ("content_type" IN ('audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav'));
-- The size is the length of the bytes (at most 10 MiB — five minutes of speech).
ALTER TABLE "lesson_recitations" ADD CONSTRAINT "ck_lesson_recitations_bytes"
    CHECK ("bytes" > 0 AND "bytes" <= 10485760 AND "bytes" = octet_length("data"));
-- At most five minutes.
ALTER TABLE "lesson_recitations" ADD CONSTRAINT "ck_lesson_recitations_duration"
    CHECK ("duration_seconds" BETWEEN 1 AND 300);
-- A rating exactly for a reviewed recitation.
ALTER TABLE "lesson_recitations" ADD CONSTRAINT "ck_lesson_recitations_rating"
    CHECK (("status" = 'reviewed') = ("rating" IS NOT NULL));
-- The review instant exactly once it is reviewed or returned.
ALTER TABLE "lesson_recitations" ADD CONSTRAINT "ck_lesson_recitations_reviewed_at"
    CHECK (("status" = 'submitted') = ("reviewed_at" IS NULL));
-- A waiting recitation carries no comment; a returned one always does.
ALTER TABLE "lesson_recitations" ADD CONSTRAINT "ck_lesson_recitations_comment_status"
    CHECK (("status" <> 'submitted' OR "comment" IS NULL) AND ("status" <> 'returned' OR "comment" IS NOT NULL));
-- The comment is trimmed and not empty.
ALTER TABLE "lesson_recitations" ADD CONSTRAINT "ck_lesson_recitations_comment"
    CHECK ("comment" IS NULL OR ("comment" = btrim("comment") AND char_length("comment") BETWEEN 1 AND 1000));

-- One recitation waits for review at a time per learner and lesson (D-R192).
CREATE UNIQUE INDEX "uq_lesson_recitations_pending" ON "lesson_recitations" ("student_user_id", "syllabus_item_id") WHERE "status" = 'submitted';

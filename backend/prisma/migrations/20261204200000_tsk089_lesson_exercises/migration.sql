-- CreateEnum
CREATE TYPE "lesson_block_kind" AS ENUM ('text', 'image', 'video', 'audio', 'pdf', 'exercise');

-- CreateEnum
CREATE TYPE "exercise_reveal" AS ENUM ('never', 'after_attempt', 'after_done');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "question_type" ADD VALUE 'fill_blank';
ALTER TYPE "question_type" ADD VALUE 'ordering';
ALTER TYPE "question_type" ADD VALUE 'matching';

-- AlterTable
ALTER TABLE "question_options" ADD COLUMN     "image_url" TEXT,
ADD COLUMN     "match_text" JSONB;

-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "image_url" TEXT;

-- CreateTable
CREATE TABLE "learning_item_blocks" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "item_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "sort_order" SMALLINT NOT NULL,
    "kind" "lesson_block_kind" NOT NULL,
    "title" JSONB,
    "content" JSONB,
    "question_id" UUID,
    "points" DECIMAL(6,2),
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "attempts_allowed" SMALLINT,
    "reveal_answer" "exercise_reveal" NOT NULL DEFAULT 'after_done',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "learning_item_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_exercise_attempts" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "block_id" UUID NOT NULL,
    "student_user_id" UUID NOT NULL,
    "attempt_no" SMALLINT NOT NULL,
    "response" JSONB NOT NULL,
    "is_correct" BOOLEAN NOT NULL,
    "points_awarded" DECIMAL(6,2) NOT NULL,
    "max_points" DECIMAL(6,2) NOT NULL,
    "snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "learning_exercise_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "learning_item_blocks_item_id_course_id_idx" ON "learning_item_blocks"("item_id", "course_id");

-- CreateIndex
CREATE INDEX "learning_item_blocks_course_id_idx" ON "learning_item_blocks"("course_id");

-- CreateIndex
CREATE INDEX "learning_item_blocks_question_id_idx" ON "learning_item_blocks"("question_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_learning_item_blocks_order" ON "learning_item_blocks"("item_id", "sort_order");

-- CreateIndex
CREATE INDEX "learning_exercise_attempts_student_user_id_idx" ON "learning_exercise_attempts"("student_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_learning_exercise_attempts_no" ON "learning_exercise_attempts"("block_id", "student_user_id", "attempt_no");

-- AddForeignKey
ALTER TABLE "learning_item_blocks" ADD CONSTRAINT "learning_item_blocks_item_id_course_id_fkey" FOREIGN KEY ("item_id", "course_id") REFERENCES "course_syllabus_items"("id", "course_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_item_blocks" ADD CONSTRAINT "learning_item_blocks_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_exercise_attempts" ADD CONSTRAINT "learning_exercise_attempts_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "learning_item_blocks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_exercise_attempts" ADD CONSTRAINT "learning_exercise_attempts_student_user_id_fkey" FOREIGN KEY ("student_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Hand-written (TSK-089, local — roadmap §4u). Every CHECK is NULL-safe; none
-- uses the three new values of `question_type` (PostgreSQL forbids using a
-- value added in the same transaction).
-- ---------------------------------------------------------------------------

-- questions / question_options: images (https) and the other side of a matching pair.
ALTER TABLE "questions" ADD CONSTRAINT "ck_questions_image_url_https"
    CHECK ("image_url" IS NULL OR ("image_url" LIKE 'https://%' AND char_length("image_url") <= 2048));
ALTER TABLE "question_options" ADD CONSTRAINT "ck_question_options_image_url_https"
    CHECK ("image_url" IS NULL OR ("image_url" LIKE 'https://%' AND char_length("image_url") <= 2048));
ALTER TABLE "question_options" ADD CONSTRAINT "ck_question_options_match_text_localized"
    CHECK ("match_text" IS NULL OR (jsonb_typeof("match_text") = 'object' AND "match_text" ? 'ar'));

-- learning_item_blocks: the order is unique per lesson and deferred (ADR-046), so a reorder swaps positions in one transaction.
DROP INDEX "uq_learning_item_blocks_order";
ALTER TABLE "learning_item_blocks" ADD CONSTRAINT "uq_learning_item_blocks_order"
    UNIQUE ("item_id", "sort_order") DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE "learning_item_blocks" ADD CONSTRAINT "ck_learning_item_blocks_sort_order"
    CHECK ("sort_order" >= 0);
ALTER TABLE "learning_item_blocks" ADD CONSTRAINT "ck_learning_item_blocks_title_localized"
    CHECK ("title" IS NULL OR (jsonb_typeof("title") = 'object' AND "title" ? 'ar'));
-- An exercise names a question and its points and has no content; any other block has content and none of those.
ALTER TABLE "learning_item_blocks" ADD CONSTRAINT "ck_learning_item_blocks_exercise_question"
    CHECK (("kind" = 'exercise') = ("question_id" IS NOT NULL));
ALTER TABLE "learning_item_blocks" ADD CONSTRAINT "ck_learning_item_blocks_exercise_points"
    CHECK (("kind" = 'exercise') = ("points" IS NOT NULL));
ALTER TABLE "learning_item_blocks" ADD CONSTRAINT "ck_learning_item_blocks_points_positive"
    CHECK ("points" IS NULL OR "points" > 0);
ALTER TABLE "learning_item_blocks" ADD CONSTRAINT "ck_learning_item_blocks_content_kind"
    CHECK (("kind" = 'exercise' AND "content" IS NULL)
        OR ("kind" <> 'exercise' AND "content" IS NOT NULL AND jsonb_typeof("content") = 'object'));
ALTER TABLE "learning_item_blocks" ADD CONSTRAINT "ck_learning_item_blocks_attempts_range"
    CHECK ("attempts_allowed" IS NULL OR ("kind" = 'exercise' AND "attempts_allowed" BETWEEN 1 AND 20));
ALTER TABLE "learning_item_blocks" ADD CONSTRAINT "ck_learning_item_blocks_required_exercise"
    CHECK (NOT "is_required" OR "kind" = 'exercise');

-- learning_exercise_attempts
ALTER TABLE "learning_exercise_attempts" ADD CONSTRAINT "ck_learning_exercise_attempts_attempt_no"
    CHECK ("attempt_no" >= 1);
ALTER TABLE "learning_exercise_attempts" ADD CONSTRAINT "ck_learning_exercise_attempts_response_object"
    CHECK (jsonb_typeof("response") = 'object');
ALTER TABLE "learning_exercise_attempts" ADD CONSTRAINT "ck_learning_exercise_attempts_snapshot_shape"
    CHECK (jsonb_typeof("snapshot") = 'object' AND "snapshot" ? 'type' AND "snapshot" ? 'prompt' AND "snapshot" ? 'options');
ALTER TABLE "learning_exercise_attempts" ADD CONSTRAINT "ck_learning_exercise_attempts_points"
    CHECK ("max_points" > 0 AND "points_awarded" >= 0 AND "points_awarded" <= "max_points");

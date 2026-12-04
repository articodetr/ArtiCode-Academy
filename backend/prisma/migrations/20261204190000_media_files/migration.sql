-- CreateTable
CREATE TABLE "media_files" (
    "file" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "course_id" UUID,
    "uploaded_by" UUID,
    "original_name" VARCHAR(200),

    CONSTRAINT "media_files_pkey" PRIMARY KEY ("file")
);

-- CreateIndex
CREATE INDEX "ix_media_files_course" ON "media_files"("course_id");

-- CreateIndex
CREATE INDEX "ix_media_files_uploaded_by" ON "media_files"("uploaded_by");

-- AddForeignKey
ALTER TABLE "media_files" ADD CONSTRAINT "media_files_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_files" ADD CONSTRAINT "media_files_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written (media in the database): the uploaded pictures of the academy
-- (today the four homepage images) keep their bytes in this table instead of
-- on the API server's disk (MEDIA_STORAGE_DIR stays as a read-only legacy
-- fallback). Additive only: the table is new and nothing reads it before the
-- code that uses it is deployed. Every column is NOT NULL, so no CHECK below
-- can evaluate to NULL.
-- ---------------------------------------------------------------------------
-- The stored name the references use: 32 random lower-case hex characters and
-- a lower-case extension — never a path or the uploader's file name.
ALTER TABLE "media_files" ADD CONSTRAINT "ck_media_files_file"
    CHECK ("file" ~ '^[0-9a-f]{32}\.[a-z0-9]{1,10}$');
-- A media type in lower case (image/png, image/jpeg, image/webp today).
ALTER TABLE "media_files" ADD CONSTRAINT "ck_media_files_content_type"
    CHECK ("content_type" ~ '^[a-z]+/[a-z0-9.+-]+$');
-- The size is the length of the bytes, so a HEAD reads it without the bytes.
ALTER TABLE "media_files" ADD CONSTRAINT "ck_media_files_bytes"
    CHECK ("bytes" > 0 AND "bytes" = octet_length("data"));
-- TSK-092 (lesson files): a homepage picture has no course; a lesson file
-- belongs to one course (its lessons, attachments and cover use it). The
-- uploader's own file name is kept for display and downloads only: trimmed,
-- 1..200 characters, never containing a path separator or a control
-- character. NULL-safe: a NULL name passes, as it should.
ALTER TABLE "media_files" ADD CONSTRAINT "ck_media_files_original_name"
    CHECK ("original_name" IS NULL OR ("original_name" = btrim("original_name") AND char_length("original_name") BETWEEN 1 AND 200 AND "original_name" !~ '[/\\[:cntrl:]]'));

-- TSK-092: a course cover may also be a picture uploaded for the course — its
-- same-origin path /api/media/<32 hex>.<png|jpg|webp> (API-371). Every cover
-- the old CHECK allowed is still allowed.
ALTER TABLE "courses" DROP CONSTRAINT "ck_courses_cover_image_url";
ALTER TABLE "courses" ADD CONSTRAINT "ck_courses_cover_image_url"
    CHECK ("cover_image_url" IS NULL OR (char_length("cover_image_url") <= 2048 AND ("cover_image_url" ~ '^https?://[^[:space:]]+$' OR "cover_image_url" ~ '^/api/media/[0-9a-f]{32}\.(png|jpg|webp)$')));

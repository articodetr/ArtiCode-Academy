-- CreateTable
CREATE TABLE "media_files" (
    "file" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_files_pkey" PRIMARY KEY ("file")
);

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

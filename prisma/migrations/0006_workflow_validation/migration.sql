ALTER TABLE "AcademicRecord"
  ADD COLUMN "subject" TEXT,
  ADD COLUMN "performance" TEXT;

ALTER TABLE "VerificationRequest"
  ADD COLUMN "dedupeKey" TEXT;

CREATE UNIQUE INDEX "VerificationRequest_dedupeKey_key"
  ON "VerificationRequest"("dedupeKey");

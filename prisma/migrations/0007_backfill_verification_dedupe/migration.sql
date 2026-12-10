WITH pending_requests AS (
  SELECT
    "id",
    "employerId" || ':' || "studentId" || ':' || COALESCE("credentialId", '') AS "dedupeKey",
    row_number() OVER (
      PARTITION BY "employerId", "studentId", "credentialId"
      ORDER BY "createdAt", "id"
    ) AS position
  FROM "VerificationRequest"
  WHERE "status" = 'PENDING_CONSENT'
)
UPDATE "VerificationRequest" AS request
SET "dedupeKey" = pending_requests."dedupeKey"
FROM pending_requests
WHERE request."id" = pending_requests."id"
  AND pending_requests.position = 1;

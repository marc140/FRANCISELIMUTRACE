CREATE TABLE "Country" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Country_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "County" (
  "id" TEXT NOT NULL,
  "code" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "countryId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "County_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Constituency" (
  "id" TEXT NOT NULL,
  "code" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "countyId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Constituency_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Ward" (
  "id" TEXT NOT NULL,
  "code" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "constituencyId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Ward_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GuardianConsent" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "guardianName" TEXT NOT NULL,
  "guardianEmail" TEXT NOT NULL,
  "guardianPhone" TEXT NOT NULL,
  "consentMethod" TEXT NOT NULL,
  "consentedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GuardianConsent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Country_code_key" ON "Country"("code");
CREATE UNIQUE INDEX "Country_name_key" ON "Country"("name");
CREATE UNIQUE INDEX "County_code_key" ON "County"("code");
CREATE UNIQUE INDEX "County_countryId_name_key" ON "County"("countryId", "name");
CREATE INDEX "County_countryId_idx" ON "County"("countryId");
CREATE UNIQUE INDEX "Constituency_code_key" ON "Constituency"("code");
CREATE UNIQUE INDEX "Constituency_countyId_name_key" ON "Constituency"("countyId", "name");
CREATE INDEX "Constituency_countyId_idx" ON "Constituency"("countyId");
CREATE UNIQUE INDEX "Ward_code_key" ON "Ward"("code");
CREATE UNIQUE INDEX "Ward_constituencyId_name_key" ON "Ward"("constituencyId", "name");
CREATE INDEX "Ward_constituencyId_idx" ON "Ward"("constituencyId");
CREATE UNIQUE INDEX "GuardianConsent_studentId_key" ON "GuardianConsent"("studentId");

ALTER TABLE "Student"
  ADD COLUMN "currentInstitutionId" TEXT,
  ADD COLUMN "wardId" TEXT,
  ADD COLUMN "locality" TEXT;

ALTER TABLE "Institution"
  ADD COLUMN "wardId" TEXT,
  ADD COLUMN "locality" TEXT;

ALTER TABLE "Employer"
  ADD COLUMN "wardId" TEXT,
  ADD COLUMN "locality" TEXT;

ALTER TABLE "Teacher"
  ADD COLUMN "wardId" TEXT,
  ADD COLUMN "locality" TEXT;

CREATE INDEX "Student_currentInstitutionId_idx" ON "Student"("currentInstitutionId");
CREATE INDEX "Student_wardId_idx" ON "Student"("wardId");
CREATE INDEX "Institution_wardId_idx" ON "Institution"("wardId");
CREATE INDEX "Teacher_wardId_idx" ON "Teacher"("wardId");
CREATE INDEX "Employer_wardId_idx" ON "Employer"("wardId");

ALTER TABLE "Student"
  ADD CONSTRAINT "Student_gender_registration_check"
  CHECK ("gender" IN ('Male', 'Female')) NOT VALID;

ALTER TABLE "County"
  ADD CONSTRAINT "County_countryId_fkey"
  FOREIGN KEY ("countryId") REFERENCES "Country"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Constituency"
  ADD CONSTRAINT "Constituency_countyId_fkey"
  FOREIGN KEY ("countyId") REFERENCES "County"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Ward"
  ADD CONSTRAINT "Ward_constituencyId_fkey"
  FOREIGN KEY ("constituencyId") REFERENCES "Constituency"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GuardianConsent"
  ADD CONSTRAINT "GuardianConsent_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "Student"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Student"
  ADD CONSTRAINT "Student_currentInstitutionId_fkey"
  FOREIGN KEY ("currentInstitutionId") REFERENCES "Institution"("id")
  ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Student_wardId_fkey"
  FOREIGN KEY ("wardId") REFERENCES "Ward"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Institution"
  ADD CONSTRAINT "Institution_wardId_fkey"
  FOREIGN KEY ("wardId") REFERENCES "Ward"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Teacher"
  ADD CONSTRAINT "Teacher_wardId_fkey"
  FOREIGN KEY ("wardId") REFERENCES "Ward"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Employer"
  ADD CONSTRAINT "Employer_wardId_fkey"
  FOREIGN KEY ("wardId") REFERENCES "Ward"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

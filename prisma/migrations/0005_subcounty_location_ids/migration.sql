ALTER TABLE "Constituency" RENAME TO "SubCounty";
ALTER TABLE "SubCounty" RENAME CONSTRAINT "Constituency_pkey" TO "SubCounty_pkey";
ALTER TABLE "SubCounty" RENAME CONSTRAINT "Constituency_countyId_fkey" TO "SubCounty_countyId_fkey";

ALTER TABLE "Ward" RENAME COLUMN "constituencyId" TO "subCountyId";
ALTER TABLE "Ward" RENAME CONSTRAINT "Ward_constituencyId_fkey" TO "Ward_subCountyId_fkey";

ALTER INDEX "Constituency_code_key" RENAME TO "SubCounty_code_key";
ALTER INDEX "Constituency_countyId_name_key" RENAME TO "SubCounty_countyId_name_key";
ALTER INDEX "Constituency_countyId_idx" RENAME TO "SubCounty_countyId_idx";
ALTER INDEX "Ward_constituencyId_name_key" RENAME TO "Ward_subCountyId_name_key";
ALTER INDEX "Ward_constituencyId_idx" RENAME TO "Ward_subCountyId_idx";

ALTER TABLE "Student"
  ADD COLUMN "countyId" TEXT,
  ADD COLUMN "subCountyId" TEXT;
ALTER TABLE "Institution"
  ADD COLUMN "countyId" TEXT,
  ADD COLUMN "subCountyId" TEXT;
ALTER TABLE "Teacher"
  ADD COLUMN "countyId" TEXT,
  ADD COLUMN "subCountyId" TEXT;
ALTER TABLE "Employer"
  ADD COLUMN "countyId" TEXT,
  ADD COLUMN "subCountyId" TEXT;

ALTER TABLE "Student"
  ADD CONSTRAINT "Student_countyId_fkey" FOREIGN KEY ("countyId") REFERENCES "County"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Student_subCountyId_fkey" FOREIGN KEY ("subCountyId") REFERENCES "SubCounty"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Institution"
  ADD CONSTRAINT "Institution_countyId_fkey" FOREIGN KEY ("countyId") REFERENCES "County"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Institution_subCountyId_fkey" FOREIGN KEY ("subCountyId") REFERENCES "SubCounty"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Teacher"
  ADD CONSTRAINT "Teacher_countyId_fkey" FOREIGN KEY ("countyId") REFERENCES "County"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Teacher_subCountyId_fkey" FOREIGN KEY ("subCountyId") REFERENCES "SubCounty"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Employer"
  ADD CONSTRAINT "Employer_countyId_fkey" FOREIGN KEY ("countyId") REFERENCES "County"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "Employer_subCountyId_fkey" FOREIGN KEY ("subCountyId") REFERENCES "SubCounty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Student_countyId_idx" ON "Student"("countyId");
CREATE INDEX "Student_subCountyId_idx" ON "Student"("subCountyId");
CREATE INDEX "Institution_countyId_idx" ON "Institution"("countyId");
CREATE INDEX "Institution_subCountyId_idx" ON "Institution"("subCountyId");
CREATE INDEX "Teacher_countyId_idx" ON "Teacher"("countyId");
CREATE INDEX "Teacher_subCountyId_idx" ON "Teacher"("subCountyId");
CREATE INDEX "Employer_countyId_idx" ON "Employer"("countyId");
CREATE INDEX "Employer_subCountyId_idx" ON "Employer"("subCountyId");

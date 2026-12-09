ALTER TYPE "Role" ADD VALUE 'TEACHER';
ALTER TYPE "AccountStatus" ADD VALUE 'DEACTIVATED';

ALTER TABLE "Student"
  ALTER COLUMN "nationalId" DROP NOT NULL,
  ALTER COLUMN "dateOfBirth" DROP NOT NULL,
  ALTER COLUMN "gender" DROP NOT NULL;

CREATE TABLE "Teacher" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "institutionId" TEXT NOT NULL,
  "fullName" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Teacher_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Teacher_userId_key" ON "Teacher"("userId");

ALTER TABLE "Teacher"
  ADD CONSTRAINT "Teacher_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Teacher"
  ADD CONSTRAINT "Teacher_institutionId_fkey"
  FOREIGN KEY ("institutionId") REFERENCES "Institution"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

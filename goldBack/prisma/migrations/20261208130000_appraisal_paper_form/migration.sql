-- Performance Appraisal paper form: workflow status, server-computed result,
-- per-criterion comments, header snapshot, achievements, potentiality and goals.
-- Additive only: every new column is nullable (or defaulted); nothing is dropped.
-- Existing appraisals become status LEGACY (no workflow actions, no notifications).

-- CreateEnum
CREATE TYPE "AppraisalStatus" AS ENUM ('LEGACY', 'SUBMITTED', 'ACKNOWLEDGED', 'APPROVED');

-- AlterTable
ALTER TABLE "Appraisal" ADD COLUMN     "achievements" TEXT,
ADD COLUMN     "additionalActivities" TEXT,
ADD COLUMN     "appraiserSignedAt" TIMESTAMP(3),
ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedById" TEXT,
ADD COLUMN     "careerDevelopment" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "careerDevelopmentOther" TEXT,
ADD COLUMN     "criteriaCount" INTEGER,
ADD COLUMN     "criterionComments" JSONB,
ADD COLUMN     "currentPositionDate" TIMESTAMP(3),
ADD COLUMN     "directManagerName" TEXT,
ADD COLUMN     "employeeGrade" TEXT,
ADD COLUMN     "employeeLine" TEXT,
ADD COLUMN     "employeeRegion" TEXT,
ADD COLUMN     "employmentDate" TIMESTAMP(3),
ADD COLUMN     "futureGoals" TEXT,
ADD COLUMN     "overallBand" TEXT,
ADD COLUMN     "overallScore" DOUBLE PRECISION,
ADD COLUMN     "potentialForOtherPositions" TEXT,
ADD COLUMN     "potentialPeriod" TEXT,
ADD COLUMN     "proposedGrade" TEXT,
ADD COLUMN     "status" "AppraisalStatus" NOT NULL DEFAULT 'LEGACY',
ADD COLUMN     "totalPoints" INTEGER;

-- AddForeignKey
ALTER TABLE "Appraisal" ADD CONSTRAINT "Appraisal_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


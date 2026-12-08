-- Coaching report becomes one session that can cover several doctors.
-- Non-destructive: no column or row is dropped. The legacy CoachingReport.doctorId
-- column is kept (now nullable) so old reports and old clients keep working.

-- AlterTable
ALTER TABLE "CoachingReport" ALTER COLUMN "doctorId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "CoachingReportDoctor" (
    "id" TEXT NOT NULL,
    "coachingReportId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoachingReportDoctor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoachingReportDoctor_doctorId_idx" ON "CoachingReportDoctor"("doctorId");

-- CreateIndex
CREATE UNIQUE INDEX "CoachingReportDoctor_coachingReportId_doctorId_key" ON "CoachingReportDoctor"("coachingReportId", "doctorId");

-- AddForeignKey
ALTER TABLE "CoachingReportDoctor" ADD CONSTRAINT "CoachingReportDoctor_coachingReportId_fkey" FOREIGN KEY ("coachingReportId") REFERENCES "CoachingReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachingReportDoctor" ADD CONSTRAINT "CoachingReportDoctor_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Backfill: every existing report gets exactly one join row from its single doctor.
-- Idempotent (safe to re-run) thanks to the unique (coachingReportId, doctorId) key.
INSERT INTO "CoachingReportDoctor" ("id", "coachingReportId", "doctorId", "note", "createdAt")
SELECT gen_random_uuid()::text, cr."id", cr."doctorId", NULL, cr."createdAt"
FROM "CoachingReport" cr
WHERE cr."doctorId" IS NOT NULL
ON CONFLICT ("coachingReportId", "doctorId") DO NOTHING;

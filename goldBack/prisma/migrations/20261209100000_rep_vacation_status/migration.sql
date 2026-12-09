-- Medical-rep vacation lifecycle.
-- Additive only: one enum value, one enum type, nullable columns, indexes, FKs.
-- A rep is ON_VACATION while an APPROVED LEAVE request has started (Asia/Riyadh date)
-- and "returnedAt" IS NULL. A RETURN_FROM_VACATION request points at its leave
-- through "leaveRequestId"; approving it (or a manager Reactivate) sets "returnedAt".

-- CreateEnum
CREATE TYPE "ReturnSource" AS ENUM ('REQUEST', 'MANAGER_REACTIVATE');

-- AlterEnum
ALTER TYPE "RequestType" ADD VALUE 'RETURN_FROM_VACATION';

-- AlterTable
ALTER TABLE "Request" ADD COLUMN     "leaveRequestId" TEXT,
ADD COLUMN     "returnSource" "ReturnSource",
ADD COLUMN     "returnedAt" TIMESTAMP(3),
ADD COLUMN     "returnedById" TEXT;

-- CreateIndex
CREATE INDEX "Request_leaveRequestId_idx" ON "Request"("leaveRequestId");

-- AddForeignKey
ALTER TABLE "Request" ADD CONSTRAINT "Request_returnedById_fkey" FOREIGN KEY ("returnedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Request" ADD CONSTRAINT "Request_leaveRequestId_fkey" FOREIGN KEY ("leaveRequestId") REFERENCES "Request"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- DATA BACKFILL (legacy approved leave must NOT lock any existing account):
-- every already-approved leave is closed as returned now. returnSource and
-- returnedById stay NULL on purpose: NULL marks a legacy/backfilled closure and
-- never produces a "reactivated" notification (that needs MANAGER_REACTIVATE).
UPDATE "Request"
SET "returnedAt" = NOW()
WHERE "type" = 'LEAVE' AND "status" = 'APPROVED' AND "returnedAt" IS NULL;

-- At most ONE pending return request per leave (race-safe). Only return requests
-- carry a leaveRequestId, so the predicate avoids using the new enum value.
-- Prisma cannot express partial indexes; never run `migrate dev` expecting it to keep this.
CREATE UNIQUE INDEX "Request_one_pending_return_per_leave"
ON "Request"("leaveRequestId")
WHERE "leaveRequestId" IS NOT NULL AND "status" = 'PENDING';

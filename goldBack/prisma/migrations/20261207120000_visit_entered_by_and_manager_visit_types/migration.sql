-- AlterEnum
-- Manager/supervisor visit types sent by the visit form (previously rejected by Prisma).
-- Each value is added in its own statement (PostgreSQL 12+ allows this inside a transaction).
ALTER TYPE "VisitType" ADD VALUE 'CHECK';
ALTER TYPE "VisitType" ADD VALUE 'COACHING';
ALTER TYPE "VisitType" ADD VALUE 'MANAGER';

-- AlterTable
-- Who physically entered the record (a manager logging a past visit for a rep, or the rep).
ALTER TABLE "Visit" ADD COLUMN     "enteredById" TEXT;

-- AddForeignKey
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "EmailRecipient" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "claimedAt" TIMESTAMPTZ(3);

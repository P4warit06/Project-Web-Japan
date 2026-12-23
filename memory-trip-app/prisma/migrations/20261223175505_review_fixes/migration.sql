-- AlterTable
ALTER TABLE "ChatSession" ADD COLUMN     "clears" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Invite" ADD COLUMN     "askedAt" TIMESTAMP(3),
ADD COLUMN     "askedByLineId" TEXT,
ADD COLUMN     "askedByName" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "aiNoticeAt" TIMESTAMP(3),
ADD COLUMN     "sessionVersion" INTEGER NOT NULL DEFAULT 0;

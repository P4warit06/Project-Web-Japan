-- DropIndex
DROP INDEX "MediaAsset_coupleSpaceId_createdAt_idx";

-- DropIndex
DROP INDEX "MediaAsset_tripId_createdAt_idx";

-- AlterTable
ALTER TABLE "MediaAsset" ADD COLUMN     "takenAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "MemoryEntry" ADD COLUMN     "authorId" TEXT;

-- CreateTable
CREATE TABLE "MemorySide" (
    "memoryEntryId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "heart" BOOLEAN NOT NULL DEFAULT false,
    "content" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemorySide_pkey" PRIMARY KEY ("memoryEntryId","userId")
);

-- CreateIndex
CREATE INDEX "MemorySide_userId_idx" ON "MemorySide"("userId");

-- CreateIndex
CREATE INDEX "MediaAsset_coupleSpaceId_takenAt_createdAt_id_idx" ON "MediaAsset"("coupleSpaceId", "takenAt", "createdAt", "id");

-- CreateIndex
CREATE INDEX "MediaAsset_tripId_takenAt_createdAt_id_idx" ON "MediaAsset"("tripId", "takenAt", "createdAt", "id");

-- CreateIndex
CREATE INDEX "MemoryEntry_authorId_idx" ON "MemoryEntry"("authorId");

-- AddForeignKey
ALTER TABLE "MemoryEntry" ADD CONSTRAINT "MemoryEntry_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemorySide" ADD CONSTRAINT "MemorySide_memoryEntryId_fkey" FOREIGN KEY ("memoryEntryId") REFERENCES "MemoryEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemorySide" ADD CONSTRAINT "MemorySide_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


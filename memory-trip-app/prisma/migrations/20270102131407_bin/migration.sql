-- CreateTable
CREATE TABLE "BinEntry" (
    "id" TEXT NOT NULL,
    "coupleSpaceId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "memoryId" TEXT,
    "title" TEXT,
    "memories" INTEGER NOT NULL DEFAULT 0,
    "content" JSONB NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BinEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BinPhoto" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "coupleSpaceId" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "memoryEntryId" TEXT,
    "uploadedById" TEXT,
    "storageKey" TEXT NOT NULL,
    "thumbnailKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "takenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BinPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BinEntry_coupleSpaceId_deletedAt_idx" ON "BinEntry"("coupleSpaceId", "deletedAt");

-- CreateIndex
CREATE INDEX "BinPhoto_entryId_idx" ON "BinPhoto"("entryId");

-- CreateIndex
CREATE INDEX "BinPhoto_uploadedById_idx" ON "BinPhoto"("uploadedById");

-- AddForeignKey
ALTER TABLE "BinEntry" ADD CONSTRAINT "BinEntry_coupleSpaceId_fkey" FOREIGN KEY ("coupleSpaceId") REFERENCES "CoupleSpace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BinPhoto" ADD CONSTRAINT "BinPhoto_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "BinEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BinPhoto" ADD CONSTRAINT "BinPhoto_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Written by hand (Prisma has no CHECK constraints): only these three kinds, and each says what it is.
ALTER TABLE "BinEntry" ADD CONSTRAINT "BinEntry_kind_check" CHECK (
  ("kind" = 'trip' AND "memoryId" IS NULL AND "title" IS NOT NULL) OR
  ("kind" = 'memory' AND "memoryId" IS NOT NULL AND "title" IS NOT NULL) OR
  ("kind" = 'photos' AND "memoryId" IS NULL AND "title" IS NULL)
);

-- CreateTable
CREATE TABLE "Letter" (
    "id" TEXT NOT NULL,
    "coupleSpaceId" TEXT NOT NULL,
    "authorId" TEXT,
    "recipientId" TEXT,
    "content" TEXT NOT NULL,
    "writtenOn" TIMESTAMP(3) NOT NULL,
    "opensOn" TIMESTAMP(3) NOT NULL,
    "opensAt" TIMESTAMP(3) NOT NULL,
    "openedAt" TIMESTAMP(3),

    CONSTRAINT "Letter_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Letter_coupleSpaceId_idx" ON "Letter"("coupleSpaceId");

-- CreateIndex
CREATE INDEX "Letter_authorId_opensAt_idx" ON "Letter"("authorId", "opensAt");

-- CreateIndex
CREATE INDEX "Letter_recipientId_opensAt_idx" ON "Letter"("recipientId", "opensAt");

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_coupleSpaceId_fkey" FOREIGN KEY ("coupleSpaceId") REFERENCES "CoupleSpace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Written by hand (Prisma has no CHECK constraints): whatever the app does, no letter is opened before its moment.
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_openedAt_check" CHECK ("openedAt" >= "opensAt");

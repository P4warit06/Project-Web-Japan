-- CreateTable
CREATE TABLE "Wish" (
    "id" TEXT NOT NULL,
    "coupleSpaceId" TEXT NOT NULL,
    "addedById" TEXT,
    "name" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "address" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Wish_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WishHeart" (
    "wishId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "WishHeart_pkey" PRIMARY KEY ("wishId","userId")
);

-- CreateIndex
CREATE INDEX "Wish_coupleSpaceId_createdAt_idx" ON "Wish"("coupleSpaceId", "createdAt");

-- CreateIndex
CREATE INDEX "Wish_addedById_idx" ON "Wish"("addedById");

-- CreateIndex
CREATE INDEX "WishHeart_userId_idx" ON "WishHeart"("userId");

-- AddForeignKey
ALTER TABLE "Wish" ADD CONSTRAINT "Wish_coupleSpaceId_fkey" FOREIGN KEY ("coupleSpaceId") REFERENCES "CoupleSpace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wish" ADD CONSTRAINT "Wish_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WishHeart" ADD CONSTRAINT "WishHeart_wishId_fkey" FOREIGN KEY ("wishId") REFERENCES "Wish"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WishHeart" ADD CONSTRAINT "WishHeart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

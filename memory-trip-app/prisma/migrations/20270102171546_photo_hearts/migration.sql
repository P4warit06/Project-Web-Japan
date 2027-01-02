-- CreateTable
CREATE TABLE "PhotoHeart" (
    "mediaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "PhotoHeart_pkey" PRIMARY KEY ("mediaId","userId")
);

-- CreateTable
CREATE TABLE "BinPhotoHeart" (
    "mediaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "BinPhotoHeart_pkey" PRIMARY KEY ("mediaId","userId")
);

-- CreateIndex
CREATE INDEX "PhotoHeart_userId_idx" ON "PhotoHeart"("userId");

-- CreateIndex
CREATE INDEX "BinPhotoHeart_userId_idx" ON "BinPhotoHeart"("userId");

-- AddForeignKey
ALTER TABLE "PhotoHeart" ADD CONSTRAINT "PhotoHeart_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhotoHeart" ADD CONSTRAINT "PhotoHeart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BinPhotoHeart" ADD CONSTRAINT "BinPhotoHeart_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "BinPhoto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BinPhotoHeart" ADD CONSTRAINT "BinPhotoHeart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

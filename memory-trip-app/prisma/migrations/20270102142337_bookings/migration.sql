-- AlterTable
ALTER TABLE "BinEntry" ADD COLUMN     "bookingId" TEXT;

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "day" TIMESTAMP(3) NOT NULL,
    "startsAt" INTEGER,
    "endDay" TIMESTAMP(3),
    "endsAt" INTEGER,
    "number" TEXT,
    "address" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ticket" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "coupleSpaceId" TEXT NOT NULL,
    "uploadedById" TEXT,
    "storageKey" TEXT NOT NULL,
    "thumbnailKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BinTicket" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "coupleSpaceId" TEXT NOT NULL,
    "uploadedById" TEXT,
    "storageKey" TEXT NOT NULL,
    "thumbnailKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BinTicket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Booking_tripId_day_idx" ON "Booking"("tripId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_storageKey_key" ON "Ticket"("storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_thumbnailKey_key" ON "Ticket"("thumbnailKey");

-- CreateIndex
CREATE INDEX "Ticket_bookingId_idx" ON "Ticket"("bookingId");

-- CreateIndex
CREATE INDEX "Ticket_coupleSpaceId_idx" ON "Ticket"("coupleSpaceId");

-- CreateIndex
CREATE INDEX "Ticket_uploadedById_idx" ON "Ticket"("uploadedById");

-- CreateIndex
CREATE INDEX "BinTicket_entryId_idx" ON "BinTicket"("entryId");

-- CreateIndex
CREATE INDEX "BinTicket_uploadedById_idx" ON "BinTicket"("uploadedById");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BinTicket" ADD CONSTRAINT "BinTicket_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "BinEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BinTicket" ADD CONSTRAINT "BinTicket_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Written by hand (Prisma has no CHECK constraints): only these five kinds.
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_kind_check" CHECK ("kind" IN ('flight', 'train', 'hotel', 'entrance', 'other'));

-- The bin gets a fourth kind. Everything that lies in it already still fits.
ALTER TABLE "BinEntry" DROP CONSTRAINT "BinEntry_kind_check";
ALTER TABLE "BinEntry" ADD CONSTRAINT "BinEntry_kind_check" CHECK (
  ("kind" = 'trip' AND "memoryId" IS NULL AND "bookingId" IS NULL AND "title" IS NOT NULL) OR
  ("kind" = 'memory' AND "memoryId" IS NOT NULL AND "bookingId" IS NULL AND "title" IS NOT NULL) OR
  ("kind" = 'photos' AND "memoryId" IS NULL AND "bookingId" IS NULL AND "title" IS NULL) OR
  ("kind" = 'booking' AND "memoryId" IS NULL AND "bookingId" IS NOT NULL AND "title" IS NOT NULL)
);

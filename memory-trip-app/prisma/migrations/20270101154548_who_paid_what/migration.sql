-- AlterTable
ALTER TABLE "BudgetItem" ADD COLUMN     "paidById" TEXT,
ADD COLUMN     "paidForId" TEXT;

-- CreateTable
CREATE TABLE "Payback" (
    "id" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Payback_tripId_idx" ON "Payback"("tripId");

-- CreateIndex
CREATE INDEX "Payback_fromId_idx" ON "Payback"("fromId");

-- CreateIndex
CREATE INDEX "BudgetItem_paidById_idx" ON "BudgetItem"("paidById");

-- CreateIndex
CREATE INDEX "BudgetItem_paidForId_idx" ON "BudgetItem"("paidForId");

-- AddForeignKey
ALTER TABLE "BudgetItem" ADD CONSTRAINT "BudgetItem_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetItem" ADD CONSTRAINT "BudgetItem_paidForId_fkey" FOREIGN KEY ("paidForId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payback" ADD CONSTRAINT "Payback_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payback" ADD CONSTRAINT "Payback_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

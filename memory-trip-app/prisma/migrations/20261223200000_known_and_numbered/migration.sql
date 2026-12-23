-- AlterTable
ALTER TABLE "ChatMessage" ADD COLUMN     "forAi" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "MediaAsset" ADD COLUMN     "seq" SERIAL NOT NULL;

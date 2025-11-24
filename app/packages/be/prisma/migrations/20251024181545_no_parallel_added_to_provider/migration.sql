-- AlterTable
ALTER TABLE "ModelVariant" ADD COLUMN     "noParallel" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Provider" ADD COLUMN     "noParallel" BOOLEAN NOT NULL DEFAULT false;

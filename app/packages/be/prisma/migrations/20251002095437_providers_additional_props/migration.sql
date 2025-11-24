-- AlterTable
ALTER TABLE "Provider" ADD COLUMN     "autoPin" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "autoPinInterval" INTEGER,
ADD COLUMN     "autoPinOnEntry" BOOLEAN NOT NULL DEFAULT false;

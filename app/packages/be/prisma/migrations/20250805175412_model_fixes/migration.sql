/*
  Warnings:

  - You are about to drop the column `pricingId` on the `Model` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[name]` on the table `Model` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[pricingId]` on the table `ModelProvided` will be added. If there are existing duplicate values, this will fail.

*/
-- DropForeignKey
ALTER TABLE "public"."Model" DROP CONSTRAINT "Model_pricingId_fkey";

-- DropIndex
DROP INDEX "public"."Model_pricingId_key";

-- AlterTable
ALTER TABLE "public"."Model" DROP COLUMN "pricingId";

-- AlterTable
ALTER TABLE "public"."ModelProvided" ADD COLUMN     "pricingId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "Model_name_key" ON "public"."Model"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ModelProvided_pricingId_key" ON "public"."ModelProvided"("pricingId");

-- AddForeignKey
ALTER TABLE "public"."ModelProvided" ADD CONSTRAINT "ModelProvided_pricingId_fkey" FOREIGN KEY ("pricingId") REFERENCES "public"."Pricing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

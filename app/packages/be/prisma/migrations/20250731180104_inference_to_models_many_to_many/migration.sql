/*
  Warnings:

  - Added the required column `lastUsedAt` to the `EvaluationScenario` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "public"."Model" DROP CONSTRAINT "Model_inferenceProviderId_fkey";

-- AlterTable
ALTER TABLE "public"."EvaluationRun" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "public"."EvaluationScenario" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "lastUsedAt" TIMESTAMP(3) NOT NULL;

-- CreateTable
CREATE TABLE "public"."_InferenceProviderToModel" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL,

    CONSTRAINT "_InferenceProviderToModel_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_InferenceProviderToModel_B_index" ON "public"."_InferenceProviderToModel"("B");

-- AddForeignKey
ALTER TABLE "public"."_InferenceProviderToModel" ADD CONSTRAINT "_InferenceProviderToModel_A_fkey" FOREIGN KEY ("A") REFERENCES "public"."InferenceProvider"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."_InferenceProviderToModel" ADD CONSTRAINT "_InferenceProviderToModel_B_fkey" FOREIGN KEY ("B") REFERENCES "public"."Model"("id") ON DELETE CASCADE ON UPDATE CASCADE;

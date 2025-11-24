/*
  Warnings:

  - You are about to drop the column `inferenceProviderId` on the `Model` table. All the data in the column will be lost.
  - You are about to drop the `_InferenceProviderToModel` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "public"."EvaluationScenarioStep" DROP CONSTRAINT "EvaluationScenarioStep_modelId_fkey";

-- DropForeignKey
ALTER TABLE "public"."_InferenceProviderToModel" DROP CONSTRAINT "_InferenceProviderToModel_A_fkey";

-- DropForeignKey
ALTER TABLE "public"."_InferenceProviderToModel" DROP CONSTRAINT "_InferenceProviderToModel_B_fkey";

-- AlterTable
ALTER TABLE "public"."Model" DROP COLUMN "inferenceProviderId";

-- DropTable
DROP TABLE "public"."_InferenceProviderToModel";

-- CreateTable
CREATE TABLE "public"."ModelProvided" (
    "id" SERIAL NOT NULL,
    "modelId" INTEGER NOT NULL,
    "inferenceProviderId" INTEGER NOT NULL,

    CONSTRAINT "ModelProvided_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "public"."EvaluationScenarioStep" ADD CONSTRAINT "EvaluationScenarioStep_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "public"."ModelProvided"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ModelProvided" ADD CONSTRAINT "ModelProvided_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "public"."Model"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ModelProvided" ADD CONSTRAINT "ModelProvided_inferenceProviderId_fkey" FOREIGN KEY ("inferenceProviderId") REFERENCES "public"."InferenceProvider"("id") ON DELETE CASCADE ON UPDATE CASCADE;

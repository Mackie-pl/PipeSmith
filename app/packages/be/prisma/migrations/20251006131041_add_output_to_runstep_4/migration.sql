/*
  Warnings:

  - You are about to drop the column `completionTokens` on the `RunStep` table. All the data in the column will be lost.
  - You are about to drop the column `costMicro` on the `RunStep` table. All the data in the column will be lost.
  - You are about to drop the column `llmRequest` on the `RunStep` table. All the data in the column will be lost.
  - You are about to drop the column `modelVariantId` on the `RunStep` table. All the data in the column will be lost.
  - You are about to drop the column `promptTokens` on the `RunStep` table. All the data in the column will be lost.
  - You are about to drop the column `totalTokens` on the `RunStep` table. All the data in the column will be lost.
  - The `outputErrors` column on the `RunStep` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `generalErrors` column on the `RunStep` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `inputErrors` column on the `RunStep` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- DropForeignKey
ALTER TABLE "public"."RunStep" DROP CONSTRAINT "RunStep_modelVariantId_fkey";

-- AlterTable
ALTER TABLE "RunStep" DROP COLUMN "completionTokens",
DROP COLUMN "costMicro",
DROP COLUMN "llmRequest",
DROP COLUMN "modelVariantId",
DROP COLUMN "promptTokens",
DROP COLUMN "totalTokens",
DROP COLUMN "outputErrors",
ADD COLUMN     "outputErrors" JSONB[],
DROP COLUMN "generalErrors",
ADD COLUMN     "generalErrors" JSONB[],
DROP COLUMN "inputErrors",
ADD COLUMN     "inputErrors" JSONB[];

-- CreateTable
CREATE TABLE "RunStepLLMData" (
    "id" SERIAL NOT NULL,
    "runStepId" INTEGER NOT NULL,
    "modelVariantId" INTEGER,
    "promptTokens" INTEGER,
    "completionTokens" INTEGER,
    "totalTokens" INTEGER,
    "costMicro" INTEGER,
    "llmRequest" JSONB,

    CONSTRAINT "RunStepLLMData_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RunStepLLMData_runStepId_key" ON "RunStepLLMData"("runStepId");

-- AddForeignKey
ALTER TABLE "RunStepLLMData" ADD CONSTRAINT "RunStepLLMData_runStepId_fkey" FOREIGN KEY ("runStepId") REFERENCES "RunStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RunStepLLMData" ADD CONSTRAINT "RunStepLLMData_modelVariantId_fkey" FOREIGN KEY ("modelVariantId") REFERENCES "ModelVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

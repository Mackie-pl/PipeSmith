/*
  Warnings:

  - You are about to drop the column `costMicro` on the `RunStepLLMData` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "RunStepLLMData" DROP COLUMN "costMicro",
ADD COLUMN     "costNano" BIGINT;

/*
  Warnings:

  - You are about to alter the column `prompt` on the `CostProfile` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `BigInt`.
  - You are about to alter the column `completion` on the `CostProfile` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `BigInt`.
  - You are about to alter the column `request` on the `CostProfile` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `BigInt`.
  - You are about to alter the column `image` on the `CostProfile` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `BigInt`.
  - You are about to alter the column `audio` on the `CostProfile` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `BigInt`.
  - You are about to alter the column `webSearch` on the `CostProfile` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `BigInt`.
  - You are about to alter the column `internalReasoning` on the `CostProfile` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `BigInt`.

*/
-- AlterTable
ALTER TABLE "CostProfile" ALTER COLUMN "prompt" SET DATA TYPE BIGINT,
ALTER COLUMN "completion" SET DATA TYPE BIGINT,
ALTER COLUMN "request" SET DATA TYPE BIGINT,
ALTER COLUMN "image" SET DATA TYPE BIGINT,
ALTER COLUMN "audio" SET DATA TYPE BIGINT,
ALTER COLUMN "webSearch" SET DATA TYPE BIGINT,
ALTER COLUMN "internalReasoning" SET DATA TYPE BIGINT;

/*
  Warnings:

  - You are about to drop the column `completedSteps` on the `Run` table. All the data in the column will be lost.
  - You are about to drop the column `failedSteps` on the `Run` table. All the data in the column will be lost.
  - You are about to drop the column `succeededSteps` on the `Run` table. All the data in the column will be lost.
  - You are about to drop the column `totalSteps` on the `Run` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Run" DROP COLUMN "completedSteps",
DROP COLUMN "failedSteps",
DROP COLUMN "succeededSteps",
DROP COLUMN "totalSteps",
ADD COLUMN     "failedExamples" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "finishedExamples" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "succeededExamples" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "totalExamples" INTEGER NOT NULL DEFAULT 0;

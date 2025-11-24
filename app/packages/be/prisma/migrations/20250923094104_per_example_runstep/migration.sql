/*
  Warnings:

  - A unique constraint covering the columns `[runId,stepId,exampleId]` on the table `RunStep` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `exampleId` to the `RunStep` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "public"."RunStep" DROP CONSTRAINT "RunStep_stepId_fkey";

-- AlterTable
ALTER TABLE "public"."RunStep" ADD COLUMN     "exampleId" INTEGER NOT NULL;

-- CreateIndex
CREATE INDEX "RunStep_exampleId_idx" ON "public"."RunStep"("exampleId");

-- CreateIndex
CREATE UNIQUE INDEX "RunStep_runId_stepId_exampleId_key" ON "public"."RunStep"("runId", "stepId", "exampleId");

-- AddForeignKey
ALTER TABLE "public"."RunStep" ADD CONSTRAINT "RunStep_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "public"."Step"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RunStep" ADD CONSTRAINT "RunStep_exampleId_fkey" FOREIGN KEY ("exampleId") REFERENCES "public"."Example"("id") ON DELETE CASCADE ON UPDATE CASCADE;

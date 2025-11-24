/*
  Warnings:

  - You are about to drop the column `benchmarkItemId` on the `FileStorage` table. All the data in the column will be lost.
  - You are about to drop the `BenchmarkItem` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "public"."FileStorage" DROP CONSTRAINT "FileStorage_benchmarkItemId_fkey";

-- DropIndex
DROP INDEX "public"."FileStorage_benchmarkItemId_idx";

-- AlterTable
ALTER TABLE "public"."FileStorage" DROP COLUMN "benchmarkItemId",
ADD COLUMN     "exampleId" INTEGER;

-- DropTable
DROP TABLE "public"."BenchmarkItem";

-- CreateTable
CREATE TABLE "public"."EvaluationExample" (
    "id" SERIAL NOT NULL,
    "input" TEXT NOT NULL,
    "scenarioId" INTEGER NOT NULL,
    "expectedOutputString" TEXT,
    "expectedOutputJson" JSONB,
    "expectedOutputType" TEXT NOT NULL DEFAULT 'string',

    CONSTRAINT "EvaluationExample_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."EvaluationScenario" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "EvaluationScenario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."EvaluationScenarioStep" (
    "id" SERIAL NOT NULL,
    "name" TEXT,
    "scenarioId" INTEGER NOT NULL,
    "modelId" INTEGER,
    "systemPromptTemplate" TEXT,
    "promptTemplate" TEXT,
    "includeFiles" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "EvaluationScenarioStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."EvaluationRun" (
    "id" SERIAL NOT NULL,
    "scenarioId" INTEGER NOT NULL,

    CONSTRAINT "EvaluationRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FileStorage_exampleId_idx" ON "public"."FileStorage"("exampleId");

-- AddForeignKey
ALTER TABLE "public"."EvaluationExample" ADD CONSTRAINT "EvaluationExample_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "public"."EvaluationScenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."EvaluationScenarioStep" ADD CONSTRAINT "EvaluationScenarioStep_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "public"."EvaluationScenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."EvaluationScenarioStep" ADD CONSTRAINT "EvaluationScenarioStep_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "public"."Model"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."EvaluationRun" ADD CONSTRAINT "EvaluationRun_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "public"."EvaluationScenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."FileStorage" ADD CONSTRAINT "FileStorage_exampleId_fkey" FOREIGN KEY ("exampleId") REFERENCES "public"."EvaluationExample"("id") ON DELETE CASCADE ON UPDATE CASCADE;

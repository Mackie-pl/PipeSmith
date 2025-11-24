/*
  Warnings:

  - You are about to drop the `EvaluationExample` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `EvaluationRun` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `EvaluationScenario` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `EvaluationScenarioStep` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `FileStorage` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `InferenceProvider` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ModelProvided` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `Pricing` table. If the table is not empty, all the data it contains will be lost.

*/
-- CreateEnum
CREATE TYPE "public"."OutputType" AS ENUM ('STRING', 'JSON', 'BINARY', 'STREAM');

-- CreateEnum
CREATE TYPE "public"."HandlerType" AS ENUM ('LLM', 'VISION', 'SCRIPT', 'API');

-- CreateEnum
CREATE TYPE "public"."RunStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELED');

-- CreateEnum
CREATE TYPE "public"."SourceType" AS ENUM ('LOCAL', 'REMOTE', 'S3');

-- DropForeignKey
ALTER TABLE "public"."EvaluationExample" DROP CONSTRAINT "EvaluationExample_scenarioId_fkey";

-- DropForeignKey
ALTER TABLE "public"."EvaluationRun" DROP CONSTRAINT "EvaluationRun_scenarioId_fkey";

-- DropForeignKey
ALTER TABLE "public"."EvaluationScenarioStep" DROP CONSTRAINT "EvaluationScenarioStep_modelId_fkey";

-- DropForeignKey
ALTER TABLE "public"."EvaluationScenarioStep" DROP CONSTRAINT "EvaluationScenarioStep_scenarioId_fkey";

-- DropForeignKey
ALTER TABLE "public"."FileStorage" DROP CONSTRAINT "FileStorage_exampleId_fkey";

-- DropForeignKey
ALTER TABLE "public"."ModelProvided" DROP CONSTRAINT "ModelProvided_modelId_fkey";

-- DropForeignKey
ALTER TABLE "public"."ModelProvided" DROP CONSTRAINT "ModelProvided_pricingId_fkey";

-- DropForeignKey
ALTER TABLE "public"."ModelProvided" DROP CONSTRAINT "ModelProvided_providerId_fkey";

-- DropTable
DROP TABLE "public"."EvaluationExample";

-- DropTable
DROP TABLE "public"."EvaluationRun";

-- DropTable
DROP TABLE "public"."EvaluationScenario";

-- DropTable
DROP TABLE "public"."EvaluationScenarioStep";

-- DropTable
DROP TABLE "public"."FileStorage";

-- DropTable
DROP TABLE "public"."InferenceProvider";

-- DropTable
DROP TABLE "public"."ModelProvided";

-- DropTable
DROP TABLE "public"."Pricing";

-- CreateTable
CREATE TABLE "public"."Example" (
    "id" SERIAL NOT NULL,
    "scenarioId" INTEGER NOT NULL,
    "inputData" JSONB NOT NULL,
    "expectedOutput" JSONB,
    "expectedOutputType" "public"."OutputType" NOT NULL DEFAULT 'STRING',
    "metadata" JSONB,

    CONSTRAINT "Example_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Scenario" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Scenario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Pipeline" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "scenarioId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Pipeline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PipelineVersion" (
    "id" SERIAL NOT NULL,
    "pipelineId" INTEGER NOT NULL,
    "version" TEXT NOT NULL,
    "steps" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PipelineVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Experiment" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "scenarioId" INTEGER NOT NULL,
    "pipelineId" INTEGER NOT NULL,
    "pipelineVersionId" INTEGER NOT NULL,
    "exampleSelector" JSONB,
    "paramOverrides" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Experiment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Step" (
    "id" SERIAL NOT NULL,
    "name" TEXT,
    "pipelineId" INTEGER NOT NULL,
    "inputSchema" JSONB,
    "outputSchema" JSONB NOT NULL,
    "handlerType" "public"."HandlerType" NOT NULL,
    "handlerConfig" JSONB NOT NULL,
    "order" INTEGER NOT NULL,
    "modelId" INTEGER,
    "modelVariantId" INTEGER,

    CONSTRAINT "Step_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Run" (
    "id" SERIAL NOT NULL,
    "experimentId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "status" "public"."RunStatus" NOT NULL DEFAULT 'PENDING',
    "metadata" JSONB,

    CONSTRAINT "Run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."RunStep" (
    "id" SERIAL NOT NULL,
    "runId" INTEGER NOT NULL,
    "stepId" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "input" JSONB,
    "output" JSONB,
    "duration" INTEGER,
    "success" BOOLEAN,
    "error" TEXT,
    "metrics" JSONB,
    "modelVariantId" INTEGER,
    "promptTokens" INTEGER,
    "completionTokens" INTEGER,
    "totalTokens" INTEGER,
    "costMicro" INTEGER,

    CONSTRAINT "RunStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Asset" (
    "id" SERIAL NOT NULL,
    "filename" TEXT NOT NULL,
    "sourceType" "public"."SourceType" NOT NULL,
    "sourceUrl" TEXT,
    "storageKey" TEXT,
    "mimeType" TEXT,
    "sizeInBytes" INTEGER,
    "isDownloaded" BOOLEAN NOT NULL DEFAULT false,
    "downloadedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,
    "exampleId" INTEGER,
    "runStepId" INTEGER,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Provider" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "isLocal" BOOLEAN NOT NULL DEFAULT false,
    "isOpenAICompatible" BOOLEAN NOT NULL DEFAULT false,
    "allowModelSearch" BOOLEAN NOT NULL DEFAULT false,
    "baseUrl" TEXT,
    "pingPath" TEXT,
    "pingInterval" INTEGER,
    "apiKey" TEXT,
    "apiKeyEnvVarName" TEXT,

    CONSTRAINT "Provider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."CostProfile" (
    "id" SERIAL NOT NULL,
    "prompt" DECIMAL(65,30) NOT NULL,
    "completion" DECIMAL(65,30) NOT NULL,
    "request" DECIMAL(65,30) NOT NULL,
    "image" DECIMAL(65,30) NOT NULL,
    "audio" DECIMAL(65,30) NOT NULL,
    "webSearch" DECIMAL(65,30) NOT NULL,
    "internalReasoning" DECIMAL(65,30) NOT NULL,
    "modelVariantId" INTEGER NOT NULL,

    CONSTRAINT "CostProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ModelVariant" (
    "id" SERIAL NOT NULL,
    "maxModelLen" INTEGER,
    "modelId" INTEGER NOT NULL,
    "providerId" INTEGER NOT NULL,

    CONSTRAINT "ModelVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."_StepDependencies" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL,

    CONSTRAINT "_StepDependencies_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "Example_scenarioId_idx" ON "public"."Example"("scenarioId");

-- CreateIndex
CREATE INDEX "Pipeline_scenarioId_idx" ON "public"."Pipeline"("scenarioId");

-- CreateIndex
CREATE INDEX "Experiment_scenarioId_idx" ON "public"."Experiment"("scenarioId");

-- CreateIndex
CREATE INDEX "Experiment_pipelineId_idx" ON "public"."Experiment"("pipelineId");

-- CreateIndex
CREATE INDEX "Experiment_pipelineVersionId_idx" ON "public"."Experiment"("pipelineVersionId");

-- CreateIndex
CREATE INDEX "Step_pipelineId_idx" ON "public"."Step"("pipelineId");

-- CreateIndex
CREATE UNIQUE INDEX "Step_pipelineId_order_key" ON "public"."Step"("pipelineId", "order");

-- CreateIndex
CREATE INDEX "Run_experimentId_idx" ON "public"."Run"("experimentId");

-- CreateIndex
CREATE INDEX "Asset_exampleId_idx" ON "public"."Asset"("exampleId");

-- CreateIndex
CREATE INDEX "Asset_sourceType_idx" ON "public"."Asset"("sourceType");

-- CreateIndex
CREATE UNIQUE INDEX "Provider_name_key" ON "public"."Provider"("name");

-- CreateIndex
CREATE UNIQUE INDEX "CostProfile_modelVariantId_key" ON "public"."CostProfile"("modelVariantId");

-- CreateIndex
CREATE UNIQUE INDEX "ModelVariant_providerId_modelId_key" ON "public"."ModelVariant"("providerId", "modelId");

-- CreateIndex
CREATE INDEX "_StepDependencies_B_index" ON "public"."_StepDependencies"("B");

-- AddForeignKey
ALTER TABLE "public"."Example" ADD CONSTRAINT "Example_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "public"."Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Pipeline" ADD CONSTRAINT "Pipeline_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "public"."Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PipelineVersion" ADD CONSTRAINT "PipelineVersion_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."Pipeline"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Experiment" ADD CONSTRAINT "Experiment_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "public"."Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Experiment" ADD CONSTRAINT "Experiment_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."Pipeline"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Experiment" ADD CONSTRAINT "Experiment_pipelineVersionId_fkey" FOREIGN KEY ("pipelineVersionId") REFERENCES "public"."PipelineVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Step" ADD CONSTRAINT "Step_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "public"."Pipeline"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Step" ADD CONSTRAINT "Step_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "public"."Model"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Step" ADD CONSTRAINT "Step_modelVariantId_fkey" FOREIGN KEY ("modelVariantId") REFERENCES "public"."ModelVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Run" ADD CONSTRAINT "Run_experimentId_fkey" FOREIGN KEY ("experimentId") REFERENCES "public"."Experiment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RunStep" ADD CONSTRAINT "RunStep_runId_fkey" FOREIGN KEY ("runId") REFERENCES "public"."Run"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RunStep" ADD CONSTRAINT "RunStep_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "public"."Step"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RunStep" ADD CONSTRAINT "RunStep_modelVariantId_fkey" FOREIGN KEY ("modelVariantId") REFERENCES "public"."ModelVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Asset" ADD CONSTRAINT "Asset_exampleId_fkey" FOREIGN KEY ("exampleId") REFERENCES "public"."Example"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Asset" ADD CONSTRAINT "Asset_runStepId_fkey" FOREIGN KEY ("runStepId") REFERENCES "public"."RunStep"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."CostProfile" ADD CONSTRAINT "CostProfile_modelVariantId_fkey" FOREIGN KEY ("modelVariantId") REFERENCES "public"."ModelVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ModelVariant" ADD CONSTRAINT "ModelVariant_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "public"."Model"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ModelVariant" ADD CONSTRAINT "ModelVariant_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "public"."Provider"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."_StepDependencies" ADD CONSTRAINT "_StepDependencies_A_fkey" FOREIGN KEY ("A") REFERENCES "public"."Step"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."_StepDependencies" ADD CONSTRAINT "_StepDependencies_B_fkey" FOREIGN KEY ("B") REFERENCES "public"."Step"("id") ON DELETE CASCADE ON UPDATE CASCADE;

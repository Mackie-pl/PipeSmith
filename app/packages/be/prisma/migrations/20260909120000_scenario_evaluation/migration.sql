ALTER TABLE "Run" ADD COLUMN "evaluationDataset" JSONB;
CREATE TABLE "EvaluationRevision" (
    "id" SERIAL PRIMARY KEY,
    "scenarioId" INTEGER NOT NULL REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "definition" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "EvaluationRevision_scenarioId_id_idx" ON "EvaluationRevision"("scenarioId", "id");
CREATE TABLE "RunEvaluation" (
    "id" SERIAL PRIMARY KEY,
    "runId" INTEGER NOT NULL REFERENCES "Run"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "revisionId" INTEGER,
    "sourceId" INTEGER,
    "definition" JSONB NOT NULL,
    "judgeSnapshot" JSONB,
    "referenceSource" TEXT NOT NULL,
    "samples" JSONB NOT NULL,
    "results" JSONB NOT NULL,
    "summary" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "error" TEXT,
    "costNano" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3)
);
CREATE INDEX "RunEvaluation_runId_id_idx" ON "RunEvaluation"("runId", "id");

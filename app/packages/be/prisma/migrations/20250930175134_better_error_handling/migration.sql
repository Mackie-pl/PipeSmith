/*
  Warnings:

  - You are about to drop the column `error` on the `RunStep` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "ValidationErrorCode" AS ENUM ('TYPE_MISMATCH', 'INVALID_FORMAT', 'MISSING_REQUIRED_FIELD', 'UNEXPECTED_FIELD', 'INVALID_FIELD_TYPE', 'EMPTY_OUTPUT', 'CASE_MISMATCH', 'WHITESPACE_MISMATCH', 'NEWLINE_MISMATCH', 'CONTENT_MISMATCH', 'EMPTY_STRING', 'DISABLED_HANDLER', 'INVALID_TEMPERATURE', 'INVALID_MAX_TOKENS', 'INVALID_PROMPT_TEMPLATE', 'INVALID_STRUCTURED_OUTPUT', 'CONFIG_VALUE_MISMATCH', 'DIFF_MISMATCH');

-- CreateEnum
CREATE TYPE "ValidationErrorSeverity" AS ENUM ('ERROR', 'WARNING', 'INFO');

-- AlterTable
ALTER TABLE "RunStep" DROP COLUMN "error";

-- CreateTable
CREATE TABLE "ValidationError" (
    "id" TEXT NOT NULL,
    "runStepId" INTEGER NOT NULL,
    "code" "ValidationErrorCode" NOT NULL,
    "message" TEXT NOT NULL,
    "severity" "ValidationErrorSeverity" NOT NULL,
    "metadata" JSONB,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ValidationError_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ValidationError_runStepId_idx" ON "ValidationError"("runStepId");

-- AddForeignKey
ALTER TABLE "ValidationError" ADD CONSTRAINT "ValidationError_runStepId_fkey" FOREIGN KEY ("runStepId") REFERENCES "RunStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;

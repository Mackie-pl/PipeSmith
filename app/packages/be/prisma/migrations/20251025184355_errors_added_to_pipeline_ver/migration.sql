-- CreateEnum
CREATE TYPE "PipelineVersionError" AS ENUM ('NOT_CONNECTED');

-- AlterTable
ALTER TABLE "PipelineVersion" ADD COLUMN     "errors" "PipelineVersionError"[] DEFAULT ARRAY['NOT_CONNECTED']::"PipelineVersionError"[];

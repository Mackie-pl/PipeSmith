-- CreateEnum
CREATE TYPE "PipelineVersionWarning" AS ENUM ('MISSING_TEMPLATE');

-- AlterTable
ALTER TABLE "PipelineVersion" ADD COLUMN     "warnings" "PipelineVersionWarning"[] DEFAULT ARRAY[]::"PipelineVersionWarning"[];

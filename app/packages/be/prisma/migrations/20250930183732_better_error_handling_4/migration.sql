/*
  Warnings:

  - You are about to drop the `ValidationError` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "public"."ValidationError" DROP CONSTRAINT "ValidationError_runStepId_fkey";

-- AlterTable
ALTER TABLE "RunStep" ADD COLUMN     "errors" JSONB;

-- DropTable
DROP TABLE "public"."ValidationError";

-- DropEnum
DROP TYPE "public"."ValidationErrorCode";

-- DropEnum
DROP TYPE "public"."ValidationErrorSeverity";

-- AlterTable
ALTER TABLE "public"."Scenario" ALTER COLUMN "expectedOutputType" DROP NOT NULL,
ALTER COLUMN "expectedOutputType" DROP DEFAULT;

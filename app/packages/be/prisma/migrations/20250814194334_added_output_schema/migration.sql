-- AlterTable
ALTER TABLE "public"."Scenario" ADD COLUMN     "expectedOutputSchema" JSONB,
ADD COLUMN     "expectedOutputType" "public"."OutputType" NOT NULL DEFAULT 'STRING';

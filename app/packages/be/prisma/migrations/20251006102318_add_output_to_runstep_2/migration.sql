-- AlterTable
ALTER TABLE "RunStep" ADD COLUMN     "generalErrors" JSONB,
ADD COLUMN     "inputErrors" JSONB,
ADD COLUMN     "inputValid" BOOLEAN;

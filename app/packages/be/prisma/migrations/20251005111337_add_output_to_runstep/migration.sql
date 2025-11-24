-- AlterTable
ALTER TABLE "RunStep" ADD COLUMN     "outputErrors" JSONB,
ADD COLUMN     "outputValid" BOOLEAN;

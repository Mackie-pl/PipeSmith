-- AlterTable
ALTER TABLE "public"."InferenceProvider" ADD COLUMN     "apiKey" TEXT,
ADD COLUMN     "apiKeyEnvVarName" TEXT,
ADD COLUMN     "pingInterval" INTEGER,
ADD COLUMN     "pingPath" TEXT;

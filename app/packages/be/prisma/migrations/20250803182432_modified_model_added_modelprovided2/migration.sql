/*
  Warnings:

  - You are about to drop the column `inferenceProviderId` on the `ModelProvided` table. All the data in the column will be lost.
  - Added the required column `providerId` to the `ModelProvided` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "public"."ModelProvided" DROP CONSTRAINT "ModelProvided_inferenceProviderId_fkey";

-- AlterTable
ALTER TABLE "public"."ModelProvided" DROP COLUMN "inferenceProviderId",
ADD COLUMN     "providerId" INTEGER NOT NULL;

-- AddForeignKey
ALTER TABLE "public"."ModelProvided" ADD CONSTRAINT "ModelProvided_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "public"."InferenceProvider"("id") ON DELETE CASCADE ON UPDATE CASCADE;

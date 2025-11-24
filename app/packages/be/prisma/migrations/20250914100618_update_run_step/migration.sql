/*
  Warnings:

  - You are about to drop the column `success` on the `RunStep` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "public"."RunStep" DROP COLUMN "success",
ADD COLUMN     "attempt" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lockedAt" TIMESTAMP(3),
ADD COLUMN     "lockedBy" TEXT,
ADD COLUMN     "scheduledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "status" "public"."RunStatus" NOT NULL DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE "public"."Scenario" ADD COLUMN     "eTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

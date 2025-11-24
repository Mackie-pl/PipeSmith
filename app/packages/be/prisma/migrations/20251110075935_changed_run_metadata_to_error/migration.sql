/*
  Warnings:

  - You are about to drop the column `metadata` on the `Run` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Run" DROP COLUMN "metadata",
ADD COLUMN     "error" JSONB;

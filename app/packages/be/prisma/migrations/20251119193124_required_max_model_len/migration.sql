/*
  Warnings:

  - Made the column `maxModelLen` on table `ModelVariant` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "ModelVariant" ALTER COLUMN "maxModelLen" SET NOT NULL;

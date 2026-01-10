/*
  Warnings:

  - The `expectedOutputType` column on the `Example` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `expectedOutputType` column on the `Scenario` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- CreateEnum
CREATE TYPE "InputOutputType" AS ENUM ('STRING', 'JSON', 'BINARY', 'STREAM', 'ENUM');

-- AlterTable
ALTER TABLE "Example" ADD COLUMN     "inputDataType" "InputOutputType" NOT NULL DEFAULT 'STRING',
DROP COLUMN "expectedOutputType",
ADD COLUMN     "expectedOutputType" "InputOutputType" NOT NULL DEFAULT 'STRING';

-- AlterTable
ALTER TABLE "Scenario" DROP COLUMN "expectedOutputType",
ADD COLUMN     "expectedOutputType" "InputOutputType";

-- DropEnum
DROP TYPE "public"."OutputType";

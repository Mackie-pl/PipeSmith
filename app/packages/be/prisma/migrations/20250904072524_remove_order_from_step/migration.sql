/*
  Warnings:

  - You are about to drop the column `order` on the `Step` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "public"."Step_pipelineId_order_key";

-- AlterTable
ALTER TABLE "public"."Step" DROP COLUMN "order";

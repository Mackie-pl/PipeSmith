/*
  Warnings:

  - The values [INPUT,OUTPUT] on the enum `HandlerType` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `errors` on the `RunStep` table. All the data in the column will be lost.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "HandlerType_new" AS ENUM ('LLM', 'VISION', 'SCRIPT', 'API', 'ENTRY', 'EXIT');
ALTER TABLE "Step" ALTER COLUMN "handlerType" TYPE "HandlerType_new" USING ("handlerType"::text::"HandlerType_new");
ALTER TYPE "HandlerType" RENAME TO "HandlerType_old";
ALTER TYPE "HandlerType_new" RENAME TO "HandlerType";
DROP TYPE "public"."HandlerType_old";
COMMIT;

-- AlterTable
ALTER TABLE "RunStep" DROP COLUMN "errors";

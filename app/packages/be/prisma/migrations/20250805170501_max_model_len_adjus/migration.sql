-- AlterTable
ALTER TABLE "public"."Model" ALTER COLUMN "maxModelLen" DROP NOT NULL;

-- AlterTable
ALTER TABLE "public"."ModelProvided" ADD COLUMN     "maxModelLen" INTEGER;

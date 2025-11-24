-- DropForeignKey
ALTER TABLE "public"."CostProfile" DROP CONSTRAINT "CostProfile_modelVariantId_fkey";

-- AddForeignKey
ALTER TABLE "CostProfile" ADD CONSTRAINT "CostProfile_modelVariantId_fkey" FOREIGN KEY ("modelVariantId") REFERENCES "ModelVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

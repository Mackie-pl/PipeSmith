-- DropForeignKey
ALTER TABLE "public"."FileStorage" DROP CONSTRAINT "FileStorage_benchmarkItemId_fkey";

-- AddForeignKey
ALTER TABLE "public"."FileStorage" ADD CONSTRAINT "FileStorage_benchmarkItemId_fkey" FOREIGN KEY ("benchmarkItemId") REFERENCES "public"."BenchmarkItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

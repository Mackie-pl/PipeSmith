-- CreateTable
CREATE TABLE "FileStorage" (
    "id" SERIAL NOT NULL,
    "filename" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "storageKey" TEXT,
    "mimeType" TEXT,
    "sizeInBytes" INTEGER,
    "isDownloaded" BOOLEAN NOT NULL DEFAULT false,
    "downloadedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,
    "benchmarkItemId" INTEGER,

    CONSTRAINT "FileStorage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FileStorage_benchmarkItemId_idx" ON "FileStorage"("benchmarkItemId");

-- CreateIndex
CREATE INDEX "FileStorage_sourceType_idx" ON "FileStorage"("sourceType");

-- AddForeignKey
ALTER TABLE "FileStorage" ADD CONSTRAINT "FileStorage_benchmarkItemId_fkey" FOREIGN KEY ("benchmarkItemId") REFERENCES "BenchmarkItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

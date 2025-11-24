-- CreateTable
CREATE TABLE "Vector" (
    "id" SERIAL NOT NULL,
    "content" TEXT NOT NULL,
    "embedding" BYTEA NOT NULL,

    CONSTRAINT "Vector_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BenchmarkItem" (
    "id" SERIAL NOT NULL,
    "input" TEXT NOT NULL,

    CONSTRAINT "BenchmarkItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."InferenceProvider" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "isLocal" BOOLEAN NOT NULL DEFAULT false,
    "isOpenAICompatible" BOOLEAN NOT NULL DEFAULT false,
    "allowModelSearch" BOOLEAN NOT NULL DEFAULT false,
    "baseUrl" TEXT NOT NULL,

    CONSTRAINT "InferenceProvider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Pricing" (
    "id" SERIAL NOT NULL,
    "prompt" TEXT NOT NULL,
    "completion" TEXT NOT NULL,
    "request" TEXT NOT NULL,
    "image" TEXT NOT NULL,
    "audio" TEXT NOT NULL,
    "webSearch" TEXT NOT NULL,
    "internalReasoning" TEXT NOT NULL,

    CONSTRAINT "Pricing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Model" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "maxModelLen" INTEGER NOT NULL,
    "inferenceProviderId" INTEGER NOT NULL,
    "pricingId" INTEGER NOT NULL,

    CONSTRAINT "Model_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Model_pricingId_key" ON "public"."Model"("pricingId");

-- AddForeignKey
ALTER TABLE "public"."Model" ADD CONSTRAINT "Model_pricingId_fkey" FOREIGN KEY ("pricingId") REFERENCES "public"."Pricing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Model" ADD CONSTRAINT "Model_inferenceProviderId_fkey" FOREIGN KEY ("inferenceProviderId") REFERENCES "public"."InferenceProvider"("id") ON DELETE CASCADE ON UPDATE CASCADE;

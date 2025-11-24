/*
  Warnings:

  - You are about to drop the column `input_modalities` on the `ModelVariant` table. All the data in the column will be lost.
  - You are about to drop the column `input_modalities_set` on the `ModelVariant` table. All the data in the column will be lost.
  - You are about to drop the column `output_modalities` on the `ModelVariant` table. All the data in the column will be lost.
  - You are about to drop the column `output_modalities_set` on the `ModelVariant` table. All the data in the column will be lost.
  - You are about to drop the column `supported_parameters` on the `ModelVariant` table. All the data in the column will be lost.
  - You are about to drop the column `supported_parameters_set` on the `ModelVariant` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "ModelVariant" DROP COLUMN "input_modalities",
DROP COLUMN "input_modalities_set",
DROP COLUMN "output_modalities",
DROP COLUMN "output_modalities_set",
DROP COLUMN "supported_parameters",
DROP COLUMN "supported_parameters_set",
ADD COLUMN     "inputModalities" TEXT[],
ADD COLUMN     "inputModalitiesSet" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "outputModalities" TEXT[],
ADD COLUMN     "outputModalitiesSet" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "supportedParameters" TEXT[],
ADD COLUMN     "supportedParametersSet" BOOLEAN NOT NULL DEFAULT false;

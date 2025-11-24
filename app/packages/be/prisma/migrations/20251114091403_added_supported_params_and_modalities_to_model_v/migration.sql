-- AlterTable
ALTER TABLE "ModelVariant" ADD COLUMN     "input_modalities" TEXT[],
ADD COLUMN     "input_modalities_set" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "output_modalities" TEXT[],
ADD COLUMN     "output_modalities_set" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "supported_parameters" TEXT[],
ADD COLUMN     "supported_parameters_set" BOOLEAN NOT NULL DEFAULT false;

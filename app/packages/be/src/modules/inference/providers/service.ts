import { ProviderInputCreate, ProviderInputUpdate } from "@prismabox/Provider";
import { prisma } from "@be/db/db";
import * as KeysService from "../keys/service";
import { buildProviderApiUrl, clearBaseUrl } from "@be/helpers";
import * as ProviderModel from "./model";
import { CostProfileInputCreate } from "@prismabox/CostProfile";
export class ProvidersService {
	static async getItems() {
		return prisma.provider.findMany();
	}

	static async getItemsWithModelsCount() {
		return prisma.provider.findMany({
			include: {
				models: true,
			},
		});
	}

	static async getItem(id: number) {
		return prisma.provider.findUnique({
			where: {
				id,
			},
			include: {
				keys: {
					select: {
						id: true,
						name: true,
						createdAt: true,
					},
				},
				models: {
					include: {
						costProfile: true,
						model: true,
					},
				},
			},
		});
	}

	static async getByVariantId(variantId: number) {
		const result = await prisma.provider.findFirst({
			where: {
				models: {
					some: {
						id: variantId,
					},
				},
			},
			include: {
				keys: true,
				models: {
					include: {
						costProfile: true,
					},
				},
			},
		});

		return result;
	}

	static async addItem(data: typeof ProviderInputCreate.static) {
		const item = await prisma.provider.create({
			data,
		});

		// if there's api key in payload, save it with dedicated service
		if (data.apiKey) {
			await KeysService.createKey({
				name: data.name + " API Key",
				providerId: item.id,
				apiKey: data.apiKey,
			});
		}

		return {
			item,
		};
	}

	static async updateItem(
		id: number,
		data: typeof ProviderInputUpdate.static,
	) {
		const item = await prisma.provider.update({
			where: {
				id,
			},
			data,
		});

		return {
			item,
		};
	}

	static async deleteItem(id: number) {
		await prisma.provider.delete({
			where: {
				id,
			},
		});

		return {
			200: "success",
		};
	}

	static async ping(id: number) {
		const item = await prisma.provider.findUnique({
			where: {
				id,
			},
		});

		if (!item?.baseUrl || !item.pingPath) {
			throw new Error("Cannot ping inference provider");
		}

		item.baseUrl = clearBaseUrl(item.baseUrl);

		const response = await fetch(item.baseUrl + item.pingPath);
		if (!response.ok) {
			throw new Error("Failed to ping inference provider");
		}

		return {
			200: "success",
		};
	}

	static async autoPinModels(providerId: number) {
		const availableModels = await this.getModels(providerId);
		const provider = await this.getItem(providerId);
		if (!provider) {
			throw new Error("Provider not found");
		}
		if (!availableModels.length) {
			throw new Error("Models not found");
		}
		const modelsToAdd = availableModels
			.filter((model) => {
				return !provider.models.some((providerModel) => {
					return providerModel.model.name === model.id;
				});
			})
			.filter((model) => {
				return model.max_model_len ?? provider.defaultMaxModelLen;
			})
			.map((model) => {
				return {
					maxModelLen:
						model.max_model_len ?? provider.defaultMaxModelLen ?? 777,
					model: {
						connectOrCreate: {
							where: {
								name: model.id,
							},
							create: {
								name: model.id,
							},
						},
					},
				};
			});
		await prisma.provider.update({
			where: {
				id: providerId,
			},
			data: {
				models: {
					create: modelsToAdd,
				},
			},
		});
		const modelsToRemove = provider.models.filter((model) => {
			return !availableModels.some((availableModel) => {
				return availableModel.id === model.model.name;
			});
		});
		await prisma.provider.update({
			where: {
				id: providerId,
			},
			data: {
				models: {
					delete: modelsToRemove.map((model) => ({ id: model.id })),
				},
			},
		});
		return prisma.modelVariant.findMany({
			where: {
				providerId,
			},
		});
	}

	static async getModels(id: number) {
		const item = await prisma.provider.findUnique({
			where: {
				id,
			},
			include: {
				keys: {
					select: {
						id: true,
					},
				},
			},
		});

		if (!item?.baseUrl || !item.isOpenAICompatible) {
			throw new Error("Cannot get models from inference provider");
		}

		const url = buildProviderApiUrl(
			item.baseUrl,
			"/models",
			item.apiPathPrefix,
		);

		// some providers (eg. Google AI Studio) require auth even to list models
		const headers: Record<string, string> = {};
		if (item.keys.length > 0) {
			const key = await KeysService.getDecryptedKey(item.keys[0].id);
			headers.Authorization = `Bearer ${key}`;
		}

		const response = await fetch(url, { headers });
		const json = await response.json();
		if (!response.ok) {
			throw new Error("Failed to get models from inference provider");
		}

		return json.data as ProviderModel.ModelVariantRawApiResponse[];
	}

	static async addModel(
		id: number,
		body: typeof ProviderModel.pinModelBody.static,
	) {
		const provider = await this.getItem(id);
		const models = await this.getModels(id);
		const model = models.find((model) => model.id === body.modelNameId);
		if (!model || !provider) {
			throw new Error("Failed to add model to inference provider");
		}

		const modelAlreadyExistsForProvider = provider.models.find(
			(model) => model.model.name === body.modelNameId,
		);
		if (modelAlreadyExistsForProvider) {
			throw new Error("Model already exists");
		}

		const modelExists = await prisma.model.findUnique({
			where: {
				name: body.modelNameId,
			},
		});

		type CostProfileWithoutModelVariantId = Omit<
			typeof CostProfileInputCreate.static,
			"modelVariantId" | "modelVariant"
		>;

		let costProfile: CostProfileWithoutModelVariantId | undefined;
		const rawCostProfile = body.costProfile;

		// FE should send cost profile in nanos
		if (rawCostProfile) {
			costProfile = {
				prompt: rawCostProfile.prompt,
				completion: rawCostProfile.completion,
				request: rawCostProfile.request,
				image: rawCostProfile.image,
				audio: rawCostProfile.audio,
				webSearch: rawCostProfile.webSearch,
				internalReasoning: rawCostProfile.internalReasoning,
				// inputCacheRead: rawCostProfile.inputCacheRead * 1000000,
				// inputCacheWrite: rawCostProfile.inputCacheWrite * 1000000,
			};
		}

		await prisma.provider.update({
			where: {
				id,
			},
			data: {
				models: {
					create: {
						maxModelLen:
							(body.maxModelLen || model.max_model_len) ?? 777,
						supportedParameters: body.supportedParameters,
						supportedParametersSet: !!body.supportedParameters,
						inputModalities: body.inputModalities,
						inputModalitiesSet: !!body.inputModalities,
						outputModalities: body.outputModalities,
						outputModalitiesSet: !!body.outputModalities,
						isFree: body.isFree,
						costProfile: costProfile
							? { create: costProfile }
							: undefined,
						model: modelExists
							? {
									connect: {
										id: modelExists.id,
									},
								}
							: {
									create: {
										name: body.modelNameId,
									},
								},
					},
				},
			},
		});

		// Query to get the newly created records
		const newModel = await prisma.model.findFirst({
			where: { name: body.modelNameId },
			orderBy: { id: "desc" },
		});

		const newModelProvided = await prisma.modelVariant.findFirst({
			where: {
				providerId: id,
				modelId: newModel?.id,
			},
			orderBy: { id: "desc" },
			include: {
				model: true,
			},
		});

		return newModelProvided;
	}

	static async unpinModel(providerId: number, modelId: number) {
		const provider = await this.getItem(providerId);
		if (!provider) {
			throw new Error(
				"Failed to unpin model from inference provider (provider not found)",
			);
		}
		const model = provider.models.find((model) => model.id === modelId);
		if (!model) {
			throw new Error(
				"Failed to unpin model from inference provider (model not found)",
			);
		}

		// Delete any associated cost profile first to satisfy FK CostProfile_modelVariantId_fkey
		if (model.costProfile) {
			await prisma.costProfile.deleteMany({
				where: {
					modelVariantId: model.id,
				},
			});
		}

		const updated = await prisma.provider.update({
			where: {
				id: providerId,
			},
			data: {
				models: {
					delete: {
						id: model.id,
					},
				},
			},
		});

		return updated;
	}
}

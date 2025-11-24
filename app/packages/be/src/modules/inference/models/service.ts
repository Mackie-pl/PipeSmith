import { prisma } from "@be/db/db";

export class ModelsService {
	static async getItems() {
		return prisma.model.findMany({
			include: {
				variants: {
					include: {
						provider: true,
					},
				},
			},
		});
	}

	// static async getItem(id: number) {
	//   return prisma.model.findUnique({
	//     where: {
	//       id,
	//     },
	//   });
	// }

	// static async addItem(
	//   name: string,
	//   maxModelLen: number | null,
	//   inferenceProviderId?: number
	// ) {
	//   const inferenceProviderConnection = inferenceProviderId
	//     ? {
	//         create: {
	//           providerId: inferenceProviderId,
	//         },
	//       }
	//     : undefined;
	//   const item = await prisma.model.create({
	//     data: {
	//       name,
	//       maxModelLen,
	//       providers: inferenceProviderConnection,
	//     },
	//   });

	//   return {
	//     item,
	//   };
	// }

	// static async updateItem(id: number, data: typeof ModelInputUpdate.static) {
	//   const item = await prisma.model.update({
	//     where: {
	//       id,
	//     },
	//     data,
	//   });

	//   return {
	//     item,
	//   };
	// }

	// static async deleteItem(id: number) {
	//   const item = await prisma.model.delete({
	//     where: {
	//       id,
	//     },
	//   });

	//   return {
	//     200: "success",
	//   };
	// }
}

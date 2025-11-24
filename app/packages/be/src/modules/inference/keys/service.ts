import { prisma } from "@be/db/db";
import { MyError } from "@be/error-handling";
import * as EncryptionService from "@be/lib/encryption";

export async function createKey(data: {
	name: string;
	providerId: number;
	apiKey: string;
}) {
	const { encrypted, iv, authTag } = EncryptionService.encrypt(data.apiKey);

	// Store encrypted key + IV + authTag together
	const encryptedData = JSON.stringify({ encrypted, authTag });

	return await prisma.aPIKey.create({
		data: {
			name: data.name,
			providerId: data.providerId,
			encryptedKey: encryptedData,
			iv,
		},
		select: {
			id: true,
			name: true,
			providerId: true,
			createdAt: true,
			// Never return encrypted key in response
		},
	});
}

export async function listKeys(providerId: number) {
	const keys = await prisma.aPIKey.findMany({
		where: { providerId },
		select: {
			id: true,
			name: true,
			providerId: true,
			createdAt: true,
			lastUsedAt: true,
			// Never return encryptedKey or iv in list
		},
		orderBy: { createdAt: "desc" },
	});

	return { data: keys };
}

export async function getDecryptedKey(id: number): Promise<string> {
	const record = await prisma.aPIKey.findUnique({
		where: { id },
		select: { encryptedKey: true, iv: true },
	});

	if (!record) {
		throw new MyError("API key not found", 404);
	}

	const { encrypted, authTag } = JSON.parse(record.encryptedKey) as {
		encrypted: string;
		authTag: string;
	};

	// Update last used timestamp
	await prisma.aPIKey.update({
		where: { id },
		data: { lastUsedAt: new Date() },
	});

	return EncryptionService.decrypt(encrypted, record.iv, authTag);
}

export async function deleteKey(id: number) {
	await prisma.aPIKey.delete({
		where: { id },
	});

	return { success: true };
}

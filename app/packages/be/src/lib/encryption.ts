// src/lib/encryption.ts
import { createCipheriv, createDecipheriv, randomBytes } from "crypto";
type BinaryLike = string | NodeJS.ArrayBufferView;

const ALGORITHM = "aes-256-gcm";

const RAW_KEY = process.env.ENCRYPTION_KEY;
if (!RAW_KEY) {
	throw new Error("ENCRYPTION_KEY is not set");
}
if (RAW_KEY.length !== 64) {
	throw new Error(
		`ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes). Current length: ${RAW_KEY.length}. Generate one with: openssl rand -hex 32`,
	);
}
const KEY = Buffer.from(RAW_KEY, "hex"); // 32 bytes = 64 hex chars

export function encrypt(plaintext: string): {
	encrypted: string;
	iv: string;
	authTag: string;
} {
	const iv: any = randomBytes(16);
	const cipher: any = createCipheriv(
		ALGORITHM,
		KEY as unknown as BinaryLike,
		iv,
	);

	let encrypted = cipher.update(plaintext, "utf8", "hex");
	encrypted += cipher.final("hex");

	const authTag = cipher.getAuthTag().toString("hex");

	return {
		encrypted,
		iv: iv.toString("hex"),
		authTag,
	};
}

export function decrypt(
	encrypted: string,
	iv: string,
	authTag: string,
): string {
	const decipher = createDecipheriv(
		ALGORITHM as any,
		KEY as any,
		Buffer.from(iv, "hex") as unknown as BinaryLike,
	);

	decipher.setAuthTag(
		Buffer.from(authTag, "hex") as unknown as NodeJS.ArrayBufferView,
	);

	let decrypted = decipher.update(encrypted, "hex", "utf8");
	decrypted += decipher.final("utf8");

	return decrypted;
}

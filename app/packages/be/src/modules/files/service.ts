// src/services/fileStorage.ts
import fs from "fs";
import path from "path";
import { createHash } from "crypto";
import { Asset, SourceType } from "../../../generated/prisma_client";
import { prisma } from "@be/db/db";

export const UPLOAD_DIR = path.join(process.cwd(), "uploads");

// Ensure upload directory exists
if (!fs.existsSync(UPLOAD_DIR)) {
	fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

export interface FileUpload {
	filename: string;
	buffer: Uint8Array;
	mimeType: string;
}

/**
 * Resolve the absolute path of a stored file from its storage key
 */
export const resolveStoragePath = (storageKey: string): string =>
	path.join(UPLOAD_DIR, storageKey);

export const fileStorageService = {
	// Save a local file (e.g. from user upload)
	async saveLocalFile(
		file: FileUpload,
		exampleItemId?: number,
	): Promise<Asset> {
		// Generate a unique storage key to avoid filename collisions
		const hash = createHash("md5")
			.update(`${file.filename}-${Date.now()}`)
			.digest("hex");

		const storageKey = `${hash}-${file.filename}`;
		const filePath = path.join(UPLOAD_DIR, storageKey);

		// Write file to disk
		await fs.promises.writeFile(filePath, file.buffer);

		// Save metadata to database
		return prisma.asset.create({
			data: {
				filename: file.filename,
				sourceType: SourceType.LOCAL,
				storageKey,
				mimeType: file.mimeType,
				sizeInBytes: file.buffer.byteLength,
				isDownloaded: true, // It's already local
				downloadedAt: new Date(),
				exampleId: exampleItemId,
			},
		});
	},

	// Register a remote URL without downloading it yet
	async registerRemoteFile(
		url: string,
		filename: string,
		exampleItemId?: number,
	): Promise<Asset> {
		return prisma.asset.create({
			data: {
				filename: filename || path.basename(url),
				sourceType: SourceType.REMOTE,
				sourceUrl: url,
				isDownloaded: false,
				exampleId: exampleItemId,
			},
		});
	},

	// Download a previously registered remote file
	async downloadRemoteFile(id: number): Promise<Asset | null> {
		const file = await prisma.asset.findUnique({ where: { id } });

		if (!file || !file.sourceUrl) return null;
		if (file.isDownloaded && file.storageKey) return file; // Already downloaded

		try {
			// Download the file
			const response = await fetch(file.sourceUrl);
			const buffer = await response.arrayBuffer();

			// Get file info
			const contentType =
				response.headers.get("content-type") ||
				"application/octet-stream";
			const contentLength = response.headers.get("content-length");
			const sizeInBytes = contentLength
				? parseInt(contentLength)
				: buffer.byteLength;

			// Save to disk
			const hash = createHash("md5")
				.update(`${file.filename}-${Date.now()}`)
				.digest("hex");

			const storageKey = `${hash}-${file.filename}`;
			const filePath = path.join(UPLOAD_DIR, storageKey);

			await fs.promises.writeFile(filePath, new Uint8Array(buffer));

			// Update database record
			return prisma.asset.update({
				where: { id },
				data: {
					storageKey,
					mimeType: contentType,
					sizeInBytes,
					isDownloaded: true,
					downloadedAt: new Date(),
				},
			});
		} catch (error) {
			console.error(`Failed to download file ${id}:`, error);
			return null;
		}
	},

	async getFile(id: number): Promise<Asset | null> {
		return prisma.asset.findUnique({ where: { id } });
	},

	// Get file path if it's downloaded, otherwise null
	async getFilePath(id: number): Promise<string | null> {
		const file = await prisma.asset.findUnique({ where: { id } });

		if (!file || !file.isDownloaded || !file.storageKey) return null;

		return path.join(UPLOAD_DIR, file.storageKey);
	},

	// Get just the URL for a file (either remote or local path)
	async getFileUrl(id: number): Promise<string | null> {
		const file = await prisma.asset.findUnique({ where: { id } });

		if (!file) return null;

		// If it's a remote file and not downloaded, return the source URL
		if (file.sourceType === SourceType.REMOTE && !file.isDownloaded) {
			return file.sourceUrl || null;
		}

		// If it's downloaded, return the local URL
		if (file.isDownloaded && file.storageKey) {
			return `/uploads/${file.storageKey}`;
		}

		return null;
	},

	// Delete a file (both database record and file if downloaded)
	async deleteFile(id: number): Promise<boolean> {
		const file = await prisma.asset.findUnique({ where: { id } });
		if (!file) return false;

		// Delete physical file if it exists
		if (file.isDownloaded && file.storageKey) {
			const filePath = path.join(UPLOAD_DIR, file.storageKey);
			try {
				await fs.promises.unlink(filePath);
			} catch (error) {
				console.error("Error deleting file:", error);
			}
		}

		// Delete metadata from database
		await prisma.asset.delete({ where: { id } });
		return true;
	},
};

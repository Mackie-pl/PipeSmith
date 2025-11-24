import { Elysia } from "elysia";
import { prisma } from "@be/db/db";

export const info = new Elysia({
	prefix: "/info",
}).get("/", async () => {
	let dbConnection = false;
	try {
		await prisma.$queryRaw`SELECT 1`;
		dbConnection = true;
	} catch (error) {
		console.error("Failed to connect to database", error);
	}
	// get version of app from package.json
	let version = "Unknown";
	try {
		version = (await Bun.file("package.json").json()).version;
	} catch (error) {
		console.error("Failed to get version from package.json", error);
	}
	return {
		dbConnection,
		version,
	};
});

export type Info = typeof info;

import { Elysia, ElysiaCustomStatusResponse, ErrorHandler } from "elysia";
import { Prisma } from "@prisma/index";

interface MyErrorData {
	status: number;
	message: string;
	suggestions?: { label: string; url: string }[];
}

export class MyError extends Error {
	suggestions?: { label: string; url: string }[];
	status: number;
	constructor(message: string | MyErrorData, status: number = 500) {
		super(message instanceof Object ? message.message : message);
		this.status = message instanceof Object ? message.status : status;
		this.suggestions =
			message instanceof Object ? message.suggestions : undefined;
	}
}

type PrismaError = {
	code: string;
	meta: {
		target: string;
	};
};

type ValidationError = {
	all: {
		path: string;
		message: string;
	}[];
};

export const errorHandler = (
	error:
		| PrismaError
		| ValidationError
		| Error
		| ElysiaCustomStatusResponse<any, any, any>,
	code: any,
	set: { status?: any },
) => {
	switch (code + "") {
		case "P2002":
			if ("meta" in error) {
				return Response.json(
					{
						message: `Oops, this ${error.meta?.target} already exists!`,
						code: "DB_P2002",
						meta: error.meta,
					},
					{
						status: 500,
					},
				);
			}
			break;
		case "VALIDATION":
			if ("all" in error) {
				// Find a specific error name (path is OpenAPI Schema compliance)
				const name = error.all.find((x: any) => x.path === "/name");

				// If has validation error, then log it
				if (name) console.log(name);
			}
			break;
		case "404":
			set.status = 404;
			return {
				message: "response" in error ? error.response : "Not found",
				ok: false,
			};
	}
	return Response.json(
		{
			message:
				"message" in error ? error.message : "Internal server error",
			code: "INTERNAL_SERVER_ERROR",
			suggestions: "suggestions" in error ? error.suggestions : undefined,
		},
		{
			status: 500,
		},
	);
};

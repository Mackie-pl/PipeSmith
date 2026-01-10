import { HTTPHeaders } from "elysia";

export const addIdToResponse = (
	request: Request,
	set: { headers: HTTPHeaders },
) => {
	const id = request.headers.get("id");
	if (id) {
		set.headers.id = id;
	}
};

export function notEmpty<TValue>(
	value: TValue | null | undefined,
): value is TValue {
	return value !== null && value !== undefined;
}

export function errorMessage(error: unknown): string {
	return error &&
		typeof error === "object" &&
		"message" in error &&
		error.message &&
		typeof error.message === "string"
		? error.message
		: "Unknown error";
}

/**
 * Clears the base URL of a provider , eg "api.openai.com/v1/" -> "https://api.openai.com"
 * @param baseUrl The base URL to clear
 * @returns The cleared base URL
 */
export const clearBaseUrl = (baseUrl: string) => {
	if (!baseUrl.startsWith("http://") && !baseUrl.startsWith("https://")) {
		baseUrl = "http://" + baseUrl;
	}

	if (baseUrl.endsWith("/v1/")) {
		return baseUrl.slice(0, -4);
	} else if (baseUrl.endsWith("/v1")) {
		return baseUrl.slice(0, -3);
	} else if (baseUrl.endsWith("/")) {
		return baseUrl.slice(0, -1);
	}
	return baseUrl;
};

export const parseJSONResponse = (response: string | object): unknown => {
	try {
		if (typeof response !== "string" && typeof response === "object") {
			return response;
		}
		if (response.startsWith("```json")) {
			const firstBacktick = response.indexOf("```");
			const secondBacktick = response.indexOf("```", firstBacktick + 3);
			response = response
				.substring(firstBacktick + 7, secondBacktick)
				.trim();
		}
		return JSON.parse(response);
	} catch (error) {
		throw new Error("Failed to parse JSON response: " + (error as string));
	}
};

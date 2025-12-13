import { OutputSchema } from "@be/types/output-schema";

export const getOnlyEnumValues = (schema: OutputSchema | undefined) => {
	const allowedValues = [];
	if (schema) {
		if ("enum" in schema && schema.enum) {
			allowedValues.push(...schema.enum);
		} else if (
			schema.type === "object" &&
			schema.properties &&
			"enum" in schema.properties
		) {
			const enumObj = schema.properties.enum;
			if ("enum" in enumObj && enumObj.enum)
				allowedValues.push(...enumObj.enum);
		}
	}
	return allowedValues;
};

export const clearAndValidateEnumValues = (
	allowedValues: unknown[],
	expectedOutput: string,
) => {
	if (!allowedValues.length)
		throw new Error("Allowed values not found in schema");
	if (allowedValues.includes(expectedOutput)) return expectedOutput;
	const trimmedVal = expectedOutput.trim();
	if (allowedValues.includes(trimmedVal)) return trimmedVal;
	if (allowedValues.includes(expectedOutput.toLowerCase()))
		return expectedOutput.toLowerCase();
	if (allowedValues.includes(trimmedVal.toLowerCase()))
		return trimmedVal.toLowerCase();
	throw new Error("Expected output does not match available enum values");
};

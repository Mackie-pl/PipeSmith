import { Prisma } from "@prisma/index";

//  that could be done to count chars on the fly, but maybe better cache it
export const exampleInputCharsCount = (
	inputData: Prisma.ExampleCreateInput["inputData"],
) => {
	// TODO handle other data formats
	if (!inputData) return 0;
	if (typeof inputData === "string") {
		return inputData.length;
	}
	if (typeof inputData === "object") {
		if (Array.isArray(inputData))
			throw new Error("Array input not supported");
		const keys = Object.keys(inputData);
		if (keys.length === 0) return 0;
		if (
			keys.length === 1 &&
			"text" in inputData &&
			typeof inputData.text === "string"
		)
			return inputData.text.length;
		throw new Error("NOT IMPLEMENTED");
	}
	throw new Error("NOT IMPLEMENTED");
};

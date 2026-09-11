import type { Prisma } from "@prisma/index";

//  that could be done to count chars on the fly, but maybe better cache it
export const exampleInputCharsCount = (
	inputData: Prisma.ExampleCreateInput["inputData"],
) => {
	if (inputData == null) return 0;
	if (typeof inputData === "string") {
		return inputData.length;
	}
	if (typeof inputData === "object") {
		const keys = Object.keys(inputData);
		if (keys.length === 0) return 0;
		if (
			keys.length === 1 &&
			"text" in inputData &&
			typeof inputData.text === "string"
		)
			return inputData.text.length;
	}
	return JSON.stringify(inputData).length;
};

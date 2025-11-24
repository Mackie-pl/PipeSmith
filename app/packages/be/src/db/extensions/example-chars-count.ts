import { Prisma } from "@prisma/index";

//  that could be done to count chars on the fly, but maybe better cache it
export const exampleInputCharsCount = Prisma.defineExtension({
	result: {
		example: {
			inputCharsCount: {
				needs: { inputData: true },
				compute(example) {
					// TODO handle other data formats
					const input = example.inputData;
					if (typeof input === "string") {
						return input.length;
					}
					if (typeof input === "object") {
						if (!input) throw new Error("Input is null");
						if (Array.isArray(input))
							throw new Error("Array input not supported");
						const keys = Object.keys(input);
						if (keys.length === 0) return 0;
						if (
							keys.length === 1 &&
							"text" in input &&
							typeof input.text === "string"
						)
							return input.text.length;
						throw new Error("NOT IMPLEMENTED");
					}
					throw new Error("NOT IMPLEMENTED");
				},
			},
		},
	},
});

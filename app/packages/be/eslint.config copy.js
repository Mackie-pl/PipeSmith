// // Basic ESLint configuration for TypeScript with ESLint v9
// import js from "@eslint/js";
// import tseslint from "@typescript-eslint/eslint-plugin";
// import tsParser from "@typescript-eslint/parser";
// import eslintConfigPrettier from "eslint-config-prettier/flat";
// import globals from "globals";

// export default [
// 	// Use JS recommended rules as base
// 	js.configs.recommended,

// 	// TypeScript specific configuration
// 	{
// 		files: ["**/*.ts", "**/*.tsx"],
// 		languageOptions: {
// 			ecmaVersion: "latest",
// 			globals: {
// 				...Object.entries(globals.node).reduce(
// 					(globals, [key]) => ({
// 						...globals,
// 						[key]: "readonly",
// 					}),
// 					{},
// 				),
// 			},
// 			sourceType: "module",
// 			parser: tsParser,
// 			parserOptions: {
// 				project: true, // Use tsconfig.json from the current directory
// 			},
// 		},
// 		plugins: {
// 			"@typescript-eslint": tseslint,
// 		},
// 		rules: {
// 			// Basic rules
// 			indent: ["error", "tab"],
// 			"linebreak-style": ["error", "windows"],
// 			quotes: ["error", "single"],
// 			semi: ["error", "always"],

// 			// TypeScript rules
// 			"@typescript-eslint/no-explicit-any": "error",

// 			// Add more rules as needed
// 		},
// 	},

// 	// Apply Prettier config last to override any formatting rules
// 	eslintConfigPrettier,
// ];

// @ts-check

import eslintConfigPrettier from "eslint-config-prettier/flat";
import eslint from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
	eslint.configs.recommended,
	tseslint.configs.strictTypeChecked,
	tseslint.configs.stylisticTypeChecked,
	eslintConfigPrettier,
	{
		languageOptions: {
			parserOptions: {
				projectService: true,
			},
		},
	},
);

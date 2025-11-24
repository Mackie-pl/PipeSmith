export const SPECIAL_NODE_IDS = {
	INPUT: 'input-node',
	OUTPUT: 'output-node',
} as const;

export type SpecialNodeIds = keyof typeof SPECIAL_NODE_IDS;

export const ERROR_MESSAGES = {
	NO_MODEL: '🤯 LLM nodes without model 🤯',
	MODEL_DELETED: '🚮 Model {{model}} was deleted 🚮',
	NOT_CONNECTED: '❌ Entry node is not connected to exit node ❌',
} as const;

export type ErrorMessages = keyof typeof ERROR_MESSAGES;

export const WARNING_MESSAGES = {
	MISSING_TEMPLATE: '🤔 No prompt template',
} as const;

export type WarningMessages = keyof typeof WARNING_MESSAGES;

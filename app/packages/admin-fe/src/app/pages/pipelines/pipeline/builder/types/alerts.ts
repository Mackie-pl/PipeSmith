import { PipelineVersionError, PipelineVersionWarning } from '@prisma/index';

export const ErrorCodes = {
	NO_MODEL: 'NO_MODEL',
	MODEL_DELETED: 'MODEL_DELETED',
	NOT_CONNECTED: 'NOT_CONNECTED',
} as const satisfies Record<PipelineVersionError, `${PipelineVersionError}`>;

export type ErrorCodes = (typeof ErrorCodes)[keyof typeof ErrorCodes];

export const WarningCodes = {
	MISSING_TEMPLATE: 'MISSING_TEMPLATE',
} as const satisfies Record<
	PipelineVersionWarning,
	`${PipelineVersionWarning}`
>;

export type WarningCodes = (typeof WarningCodes)[keyof typeof WarningCodes];

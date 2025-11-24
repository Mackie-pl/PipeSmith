import { HandlerType } from '@admin/pages/pipelines/pipeline/builder/rete/types';
import type { ValidationErrorCode as BeValidationErrorCode } from '@be/modules/experiments/execution/types/error.types';
import type { $Enums } from '@prisma/index';
import type { RunPlain } from '@prismabox/Run';

export type RunInput = Omit<
	typeof RunPlain.static,
	'metadata' | 'experimentId'
>;

export interface RunStepUpdate {
	runStepId: number;
	status: RunStatus;
	runId: number;
	handlerType: HandlerType;
}

export interface RunUpdate {
	status: RunStatus;
	runId: number;
}

export const ValidationErrorCode = {
	TYPE_MISMATCH: 'TYPE_MISMATCH',
	INVALID_FORMAT: 'INVALID_FORMAT',
	MISSING_REQUIRED_FIELD: 'MISSING_REQUIRED_FIELD',
	UNEXPECTED_FIELD: 'UNEXPECTED_FIELD',
	INVALID_FIELD_TYPE: 'INVALID_FIELD_TYPE',
	EMPTY_OUTPUT: 'EMPTY_OUTPUT',
	CASE_MISMATCH: 'CASE_MISMATCH',
	WHITESPACE_MISMATCH: 'WHITESPACE_MISMATCH',
	NEWLINE_MISMATCH: 'NEWLINE_MISMATCH',
	CONTENT_MISMATCH: 'CONTENT_MISMATCH',
	EMPTY_STRING: 'EMPTY_STRING',
	DISABLED_HANDLER: 'DISABLED_HANDLER',
	INVALID_TEMPERATURE: 'INVALID_TEMPERATURE',
	INVALID_MAX_TOKENS: 'INVALID_MAX_TOKENS',
	INVALID_PROMPT_TEMPLATE: 'INVALID_PROMPT_TEMPLATE',
	INVALID_STRUCTURED_OUTPUT: 'INVALID_STRUCTURED_OUTPUT',
	CONFIG_VALUE_MISMATCH: 'CONFIG_VALUE_MISMATCH',
	DIFF_MISMATCH: 'DIFF_MISMATCH',
	UNKNOWN: 'UNKNOWN',
	VALUE_MISMATCH: 'VALUE_MISMATCH',
} as const satisfies Record<BeValidationErrorCode, `${BeValidationErrorCode}`>;
export type ValidationErrorCode =
	(typeof ValidationErrorCode)[keyof typeof ValidationErrorCode];

export type CloneConfirmType = 'start' | 'no-start';

export const RunStatus = {
	COMPLETED: 'COMPLETED',
	FAILED: 'FAILED',
	CANCELED: 'CANCELED',
	RUNNING: 'RUNNING',
	PENDING: 'PENDING',
} as const satisfies Record<$Enums.RunStatus, `${$Enums.RunStatus}`>;
export type RunStatus = (typeof RunStatus)[keyof typeof RunStatus];

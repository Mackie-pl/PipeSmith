import { MainInputOutputTypes } from '@admin/types/types';
import type { $Enums } from '@prisma/index';
import { DataNode } from './custom-models/nodes/data-node';
import { InputNode } from './custom-models/nodes/input-node';
import { OutputNode } from './custom-models/nodes/output-node';
import { ClassicPreset, GetSchemes } from 'rete';
import { AngularArea2D } from 'rete-angular-plugin/20';

// export enum HandlerType {
// 	LLM = 'LLM',
// 	VISION = 'VISION',
// 	SCRIPT = 'SCRIPT',
// 	API = 'API',
// 	INPUT = 'INPUT',
// 	OUTPUT = 'OUTPUT',
// }

export const HandlerType = {
	LLM: 'LLM',
	VISION: 'VISION',
	SCRIPT: 'SCRIPT',
	API: 'API',
	ENTRY: 'ENTRY',
	EXIT: 'EXIT',
} as const satisfies Record<string, $Enums.HandlerType>;
export type HandlerType = (typeof HandlerType)[keyof typeof HandlerType];

export function isHandlerType(handler: string): handler is HandlerType {
	return Object.values(HandlerType).includes(handler as HandlerType);
}

// Utility type: pick properties that exist in both A and B, with their types intersected
export type PropsInBoth<A, B> = {
	[K in Extract<keyof A, keyof B>]?: A[K] & B[K];
};

// Utility types to compute common keys and pick them from a target type
export type CommonKeys<A, B> = Extract<keyof A, keyof B>;
export type PickCommonFrom<T, U> = Pick<T, CommonKeys<T, U>>;
export type CommonAssignable<A, B> = { [K in CommonKeys<A, B>]: A[K] & B[K] };

export interface NodeData {
	type: MainInputOutputTypes;
	schema?: Record<string, unknown>;
	entryNodeConnected: boolean;
	dbId?: number;
	nodeId: string;
}

export const NodeEditedProps = {
	NO_DB_DATA: 'Data not yet saved to DB',
	NAME: 'Name',
	LAYOUT: 'Layout',
	HANDLER_TYPE: 'Handler Type',
	INPUT_SCHEMA: 'Input Schema',
	OUTPUT_SCHEMA: 'Output Schema',
	DEPENDS_ON: 'Depends On',
} as const;

type Key = keyof typeof NodeEditedProps;

// Create type-safe keys object without repeating values
export const NodeEditedPropsKeys = Object.fromEntries(
	Object.entries(NodeEditedProps).map(([key]) => [key, key]),
) as { [K in Key]: K };

export type NodeEditedPropsKeys = (typeof NodeEditedPropsKeys)[Key];

export type CustomNode = DataNode | InputNode | OutputNode;

export type Schemes = GetSchemes<
	CustomNode,
	ClassicPreset.Connection<ClassicPreset.Node, ClassicPreset.Node>
>;
export type AreaExtra = AngularArea2D<Schemes>;

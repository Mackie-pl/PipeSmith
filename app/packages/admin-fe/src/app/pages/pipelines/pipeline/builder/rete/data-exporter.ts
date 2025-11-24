import { PipelinesModel } from '@be/modules/pipelines/model';
import { DataNode, ensureDataNode } from './custom-models/nodes/data-node';
import { InputNode } from './custom-models/nodes/input-node';
import { OutputNode } from './custom-models/nodes/output-node';
import type { StepInputCreate } from '@prismabox/Step';
import { SchemaAnalyzer } from '@admin/shared/utils/schema-analyzer';
import { PropsInBoth, Schemes, AreaExtra } from './types';
import { AreaPlugin } from 'rete-area-plugin';

type CustomNode = DataNode | InputNode | OutputNode;

export const nodeExporter = (
	area: AreaPlugin<Schemes, AreaExtra>,
	pipelineId?: number,
) => {
	return (node: CustomNode) => {
		const nodeView = area.nodeViews.get(node.id);
		const customNode = node as CustomNode;
		const isExisting = customNode.dbId !== undefined;
		const rawModel =
			customNode instanceof DataNode ? customNode.model : null;

		let model = undefined;
		let modelVariant = undefined;

		if (rawModel && typeof rawModel === 'object' && 'modelId' in rawModel) {
			if (rawModel.modelId === null || rawModel.variantId === null)
				throw new Error('Model id or variant is null');
			model = { connect: { id: rawModel.modelId } };
			modelVariant = { connect: { id: rawModel.variantId } };
		}
		// const model =
		// 	rawModel &&
		// 	typeof rawModel === 'object' &&
		// 	'modelId' in rawModel
		// 		? { connect: { id: rawModel.modelId } }
		// 		: undefined;
		// const modelVariant =
		// 	rawModel &&
		// 	typeof rawModel === 'object' &&
		// 	'modelId' in rawModel
		// 		? { connect: { id: rawModel.variantId } }
		// 		: undefined;

		const handlerConfig = ensureDataNode(customNode)?.handlerConfig;
		console.log('handlerConfig', handlerConfig);
		if (handlerConfig) {
			console.log('handlerConfig 2', handlerConfig, rawModel);
			if (
				rawModel &&
				typeof rawModel === 'object' &&
				rawModel.variantId !== null
			) {
				console.log('rawModel', rawModel);
				handlerConfig._usedModelName = rawModel.modelName;
				handlerConfig._usedModelProviderName = rawModel.providerName;
			} else {
				handlerConfig._usedModelName = '';
				handlerConfig._usedModelProviderName = '';
			}
		}

		const dataToReturn = {
			name: customNode.label,
			handlerType: customNode.handlerType,
			inputSchema:
				SchemaAnalyzer.FeIOSchemaToBeIOSchema(
					customNode.inputSchemaType,
					customNode.inputSchema,
				) || {},
			outputSchema:
				SchemaAnalyzer.FeIOSchemaToBeIOSchema(
					customNode.outputSchemaType,
					customNode.outputSchema,
				) || {},
			dependsOnInput: customNode.dependsOn,
			layout: nodeView?.position,
			model,
			modelVariant,
			handlerConfig,
		} satisfies PropsInBoth<
			typeof PipelinesModel.updateExistingStepBody.static & {
				dependsOnInput?: (number | string)[];
			},
			typeof StepInputCreate.static & {
				dependsOnInput?: (number | string)[];
			}
		>;
		if (isExisting) {
			if (!customNode.dbId) throw new Error('Node has no dbId');
			const step: typeof PipelinesModel.updateExistingStepBody.static = {
				id: customNode.dbId,
				...dataToReturn,
			};
			return step;
		} else {
			if (!pipelineId) throw new Error('Pipeline id is not set');
			const step: typeof StepInputCreate.static & {
				nodeId: string;
			} = {
				...dataToReturn,
				handlerConfig: {},
				nodeId: customNode.id,
				pipeline: {
					connect: {
						id: pipelineId,
					},
				},
			};
			return step;
		}
	};
};

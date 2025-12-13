import { computed, Injector, signal } from '@angular/core';
import { NodeEditor, ClassicPreset } from 'rete';
import { AreaPlugin, AreaExtensions } from 'rete-area-plugin';
import {
	ConnectionPlugin,
	Presets as ConnectionPresets,
} from 'rete-connection-plugin';
import { AngularPlugin, Presets } from 'rete-angular-plugin/20';
import { InputOutputNodeComponent } from './custom-renderers/input-output-node/input-output-node.component';
import { MySelector } from './selector';
import { InputNode } from './custom-models/nodes/input-node';
import { OutputNode } from './custom-models/nodes/output-node';

import { DataflowEngine } from 'rete-engine';
import { Injectable } from '@angular/core';
import { SelectorEntity } from 'rete-area-plugin/_types/extensions/selectable';
import { DataNode } from './custom-models/nodes/data-node';
import type { PipelinesModel } from '@be/modules/pipelines/model';
import type { StepPlain } from '@prismabox/Step';
import { CustomSocketComponent } from './custom-renderers/sockets/custom-socket.component';
import { AreaExtra, CustomNode, HandlerType, Schemes } from './types';
import { SchemaAnalyzer } from '@admin/shared/utils/schema-analyzer';
import { DataNodeComponent } from './custom-renderers/data-node/data-node.component';
import { ModelsConnector } from '@admin/shared/services/models.connector';
import { Step } from '@admin/pages/pipelines/pipelines.service';
import { AlertService } from '../alert.service';
import { inject } from '@angular/core';
import { ErrorCodes, WarningCodes } from '../types/alerts';
import { nodeExporter } from './data-exporter';
import { NzMessageRef, NzMessageService } from 'ng-zorro-antd/message';

@Injectable()
export class ReteService {
	pipelineId?: number;
	socket?: ClassicPreset.Socket;
	editor = signal<NodeEditor<Schemes> | null>(null);
	engine?: DataflowEngine<any>;
	area?: AreaPlugin<Schemes, AreaExtra>;
	connection?: ConnectionPlugin<Schemes, AreaExtra>;
	render?: AngularPlugin<Schemes, AreaExtra>;
	selector?: MySelector<SelectorEntity>;

	selectedEntity = signal<SelectorEntity | null>(null);
	noConnectionError = signal<boolean>(false);
	firstProcessCompleted = signal<boolean>(false);
	slotsStateMap = signal<
		Map<string, { connected: boolean; connectedToSchema: boolean }>
	>(new Map());

	alertService = inject(AlertService);
	private readonly messageService = inject(NzMessageService);

	selectedNode = computed(() => {
		const id = this.selectedEntity()?.id;
		if (!id) {
			return null;
		}
		return this.editor()?.getNode(id) as CustomNode;
	});
	selectedNodeAfterDrag = computed(() => {
		if (!this.dragging()) {
			return this.selectedNode();
		}
		return this.lastLoaded() === this.selectedNode()
			? this.selectedNode()
			: null;
	});

	dragging = signal<boolean>(false);
	lastLoaded = signal<CustomNode | null>(null);

	// called from outside by rete.js
	selectNode(node: SelectorEntity) {
		// this.lastSelected.set(this.selectedNode());
		this.selectedEntity.set(node);
	}

	private updateStatusForNode(node: CustomNode) {
		this.area?.update('node', node.id);
		node.updateEditedState();
		if (node instanceof DataNode && node.handlerType === HandlerType.LLM) {
			if (node.model === 'null' || !node.model.variantId) {
				if (node.handlerConfig?._usedModelName) {
					this.alertService.addError(ErrorCodes.MODEL_DELETED, {
						model: node.handlerConfig._usedModelName,
					});
				} else {
					this.alertService.addError(ErrorCodes.NO_MODEL);
				}
			}

			if (!node.handlerConfig?.promptTemplate)
				this.alertService.addWarning(WarningCodes.MISSING_TEMPLATE);
		}
	}

	// update warnings/errors/edited states
	updateStatus() {
		this.alertService.clear();
		this.editor()
			?.getNodes()
			.forEach((n) => this.updateStatusForNode(n as CustomNode));
		if (this.noConnectionError()) {
			this.alertService.addError(ErrorCodes.NOT_CONNECTED);
		}
	}

	// process data / connections etc
	async process() {
		this.updateStatus();
		this.engine?.reset();

		await Promise.all(
			this.editor()
				?.getNodes()
				//   .filter((n) => n instanceof AddNode)
				.map((n) => this.engine?.fetch(n.id)) || [],
		);

		const isEntryNodeConnectedToExitNode = this.editor()
			?.getNodes()
			.find((n) => {
				if (n instanceof OutputNode) {
					return n.entryNodeConnected();
				}
				return false;
			});
		this.editor()
			?.getNodes()
			.map((n) => n.updateEditedState());
		this.noConnectionError.set(!isEntryNodeConnectedToExitNode);
		this.firstProcessCompleted.set(true);
		this.updateStatus();
	}

	getStepsData(): (typeof PipelinesModel.updateStepsBody.static)['steps'] {
		const editor = this.editor();
		if (!editor || !this.area) return [];
		const exporter = nodeExporter(this.area, this.pipelineId);
		return editor.getNodes().map((node) => exporter(node));
	}

	async createEditor(
		container: HTMLElement,
		injector: Injector,
		pipelineId: number,
	) {
		this.pipelineId = pipelineId;

		this.editor.set(new NodeEditor<Schemes>());
		this.engine = new DataflowEngine<any>();

		this.area = new AreaPlugin<Schemes, AreaExtra>(container);
		this.connection = new ConnectionPlugin<Schemes, AreaExtra>();
		this.render = new AngularPlugin<Schemes, AreaExtra>({ injector });
		const selector = new MySelector({
			service: this,
		});

		AreaExtensions.selectableNodes(this.area, selector, {
			accumulating: AreaExtensions.accumulateOnCtrl(),
		});

		AreaExtensions.snapGrid(this.area, {
			size: 20,
		});

		this.render.addPreset(
			Presets.classic.setup({
				customize: {
					node(context) {
						if (
							context.payload instanceof InputNode ||
							context.payload instanceof OutputNode
						) {
							return InputOutputNodeComponent;
						}
						return DataNodeComponent; // use built-in classic component
					},
					socket() {
						return CustomSocketComponent;
					},
				},
			}),
		);

		this.connection.addPreset(ConnectionPresets.classic.setup());

		this.editor()?.use(this.area);
		this.editor()?.use(this.engine);
		this.area.use(this.connection);
		this.area.use(this.render);

		AreaExtensions.simpleNodesOrder(this.area);

		this.area.addPipe((context) => {
			if (context.type === 'pointerup') this.dragging.set(false);
			if (context.type === 'nodepicked') this.dragging.set(true);
			if (context.type === 'nodedragged') {
				const nodeId = context.data.id;
				const node = this.editor()?.getNode(nodeId) as CustomNode;
				const nodeView = this.area?.nodeViews.get(node.id);
				if (nodeView) {
					node.layout = {
						x: nodeView.position.x,
						y: nodeView.position.y,
					};
					node.updateEditedState();
				}
			}
			return context;
		});
		this.area.addPipe((context) => {
			if (
				['connectioncreated', 'connectionremoved'].includes(
					context.type,
				)
			) {
				if (this.firstProcessCompleted()) this.process();
			}
			return context;
		});

		const editor = this.editor();
		if (!editor) return;

		AreaExtensions.zoomAt(this.area, editor.getNodes());

		return () => this.area?.destroy();
	}

	async addNodesFromBE(
		steps: Step[],
		models: Awaited<
			ReturnType<ModelsConnector['getAllModelsAndVariants']>
		> | null,
	) {
		let lastX: number | null = null;
		for (const step of steps) {
			let node: CustomNode;
			if (step.handlerType === HandlerType.ENTRY) {
				node = new InputNode(step);
				({
					schemaType: node.outputSchemaType,
					JSONSchema: node.outputSchema,
				} = SchemaAnalyzer.BeIOSchemaToFeIOSchema(step.outputSchema));
				await this.editor()?.addNode(node);
			} else if (step.handlerType === HandlerType.EXIT) {
				node = new OutputNode(step);
				({
					schemaType: node.inputSchemaType,
					JSONSchema: node.inputSchema,
				} = SchemaAnalyzer.BeIOSchemaToFeIOSchema(step.inputSchema));
				await this.editor()?.addNode(node);
			} else {
				const modelObj =
					step.modelVariantId !== null
						? models?.find((m) => m.id === step.modelId)
						: null;
				const variantId =
					modelObj && step.modelVariantId !== null
						? modelObj.variants.find(
								(v) => v.id === step.modelVariantId,
							)?.id
						: null;
				const variantObj = modelObj?.variants.find(
					(v) => v.id === variantId,
				);
				const modelData =
					modelObj && variantId
						? {
								modelId: modelObj.id,
								variantId,
								modelName: modelObj.name || '???',
								providerName:
									variantObj?.provider.name || '???',
							}
						: undefined;

				if (step.handlerType === HandlerType.LLM) {
					step.handlerConfig = step.handlerConfig || {};
					step.handlerConfig.schemaType =
						step.handlerConfig.schemaType || undefined;
				}

				// if (!modelData) this.alertService.addError(ErrorCodes.NO_MODEL);

				node = new DataNode(
					step.name || '???',
					step.handlerType as HandlerType,
					step,
					modelData,
				);
				({
					schemaType: node.inputSchemaType,
					JSONSchema: node.inputSchema,
				} = SchemaAnalyzer.BeIOSchemaToFeIOSchema(step.inputSchema));
				({
					schemaType: node.outputSchemaType,
					JSONSchema: node.outputSchema,
				} = SchemaAnalyzer.BeIOSchemaToFeIOSchema(step.outputSchema));
				await this.editor()?.addNode(node);
			}
			const x: number =
				step.layout?.x || (lastX === null ? 0 : lastX + 320);
			const y = step.layout?.y || 0;

			lastX = x;

			node.layout = { x, y };

			await this.area?.translate(node.id, { x, y });
		}
		// now, add connections
		for (const step of steps) {
			const node = (this.editor()?.getNodes() as CustomNode[]).find(
				(n) => n.dbId === step.id,
			);
			if (step.dependsOn)
				for (const dependsOn of step.dependsOn) {
					const dependsOnNode = (
						this.editor()?.getNodes() as CustomNode[]
					).find((n) => n.dbId === dependsOn.id);
					if (dependsOnNode && node) {
						// defaults below are keys on input/output elements
						const conn = new ClassicPreset.Connection(
							dependsOnNode,
							'default',
							node,
							'default',
						);

						await this.editor()?.addConnection(conn as any);
					}
				}
		}
		const editor = this.editor();
		if (!editor) return;
		AreaExtensions.zoomAt(this.area!, editor.getNodes());

		this.process();
	}

	// after saving, update nodes with new data, possibly marking all as non-edited
	updateWithBEData(steps: (typeof StepPlain.static)[]) {
		this.editor()
			?.getNodes()
			.forEach((n) => {
				const node = n as CustomNode;
				const nodeView = this.area?.nodeViews.get(node.id);
				const foundData = steps.find(
					(s) =>
						s.layout?.x === nodeView?.position.x &&
						s.layout?.y === nodeView?.position.y,
				);
				if (foundData) {
					node.dbData = foundData;
					node.editedProps.set([]);
				}
			});
	}

	addNode() {
		// if (!this.socket) return;
		// find step name like "My step X" where X is a number, and this doesen't exist
		let i = 1;
		let stepName = `My step ${i}`;
		while (this.editor()?.getNode(stepName)) {
			stepName = `My step ${i}`;
			i++;
		}
		const node = new DataNode(stepName, HandlerType.LLM);
		this.editor()?.addNode(node);
		this.process();
	}

	areNodesEdited() {
		const editor = this.editor();
		if (!editor) return false;
		return editor
			.getNodes()
			.some((node) => (node as CustomNode).isEdited());
	}

	// get from slot or slotS if multislot
	getSchemaFromSlot(
		node: CustomNode,
		slot: 'input' | 'output',
	): NzMessageRef | void {
		let nonEmptySchemaSet = false;
		const oppositeSlot = slot === 'input' ? 'output' : 'input';
		const connectedNodes = this.editor()
			?.getConnections()
			.filter((conn) => {
				return conn[slot === 'input' ? 'target' : 'source'] === node.id;
			});
		if (!connectedNodes?.length)
			return this.messageService.create('error', 'No connected nodes');
		if (node.getSchemaType(slot) === 'json-multi-slot') {
			throw new Error('multi-slot not implemented');
		} else {
			const targetNode = this.editor()?.getNode(connectedNodes[0].target);
			if (!targetNode) throw new Error('No connected nodes'); // should never happen
			if (connectedNodes[0].targetInput === 'default') {
				node.setSchemaType(
					slot,
					targetNode.getSchemaType(oppositeSlot),
				);
				node.setSchema(slot, targetNode.getSchema(oppositeSlot));
				nonEmptySchemaSet = node.getSchemaType(slot) !== 'none';
				const key = slot === 'input' ? 'inputs' : 'outputs';
				(node[key].default?.socket as any).defined = true;
			} else {
				throw new Error('multi-slot not implemented');
			}
		}
		if (nonEmptySchemaSet) {
			this.messageService.create('success', 'Schema set');
		} else {
			this.messageService.create('warning', 'Empty schema used');
		}
		this.process();
	}
}

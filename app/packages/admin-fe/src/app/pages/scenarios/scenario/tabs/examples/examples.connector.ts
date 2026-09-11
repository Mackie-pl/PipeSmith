import { Injectable } from '@angular/core';
import { treaty } from '@elysiajs/eden';
import type { EvaluationExamples } from '@be/modules/examples';
import type { ExampleInputUpdate } from '@prismabox/Example';
import { $Enums, Scenario } from '@prisma/index';
import { ExampleObj } from '@admin/models/example.model';
import type { JsonObject, JsonValue } from '@prisma/runtime/library';
import { EdenConfigService } from '@admin/shared/eden.config';
import { inject } from '@angular/core';
import { ImportConfig } from '../../scenario.types';
import { ModelSelection } from '@admin/types/types';
import { detectImportFormat } from '@be/types/example-import';

@Injectable({ providedIn: 'root' })
export class ExamplesConnector {
	edenConfig = inject(EdenConfigService);

	be = treaty<EvaluationExamples>(
		this.edenConfig.baseUrl,
		this.edenConfig.config,
	);

	addNewExampleItem(
		scenario: Scenario | number,
		input: string | JsonObject,
		urls: string[],
		expectedOutputType?: $Enums.InputOutputType | null,
		expectedOutput?: JsonValue | string | null,
	) {
		const scenarioId =
			typeof scenario === 'number' ? scenario : scenario.id;
		return this.be.examples.item.post({
			scenario: { connect: { id: scenarioId } },
			inputData: input,
			fileURLs: urls,
			expectedOutputType: expectedOutputType || undefined,
			expectedOutput,
		});
	}

	addNewExampleItems(
		scenario: Scenario,
		examples: { input: unknown; expected_output: unknown }[],
	) {
		const scenarioId =
			typeof scenario === 'number' ? scenario : scenario.id;
		const body = examples.map((ex) => ({
			scenario: { connect: { id: scenarioId } },
			inputData: ex.input,
			fileURLs: [],
			expectedOutputType: scenario.expectedOutputType || undefined,
			expectedOutput: ex.expected_output || undefined,
		}));
		return this.be.examples.items.post(body);
	}

	async importExamples(
		scenario: Scenario | number,
		file?: File,
		text?: string,
		options?: ImportConfig,
	) {
		const scenarioId =
			typeof scenario === 'number' ? scenario : scenario.id;
		if (file && text !== undefined) throw new Error('Provide exactly one file or text source.');
		// Eden coerces nested multipart objects to "[object Object]". Send the
		// UTF-8 contents and typed settings together as JSON to preserve mappings.
		const source = file ? await file.text() : text;
		return this.be.examples.import.post({
			scenarioId,
			text: source,
			options: file ? { format: detectImportFormat(source ?? '', file.name), ...options } : options,
		});
	}

	async getExampleItems(
		scenario: Scenario | number,
		page?: number,
		pageSize?: number,
	) {
		const scenarioId =
			typeof scenario === 'number' ? scenario : scenario.id;
		console.log('getExampleItems', scenarioId);
		const response = await this.be.examples.items.get({
			query: { scenarioId, page, pageSize },
		});
		if (!response.data) {
			throw new Error('Failed to fetch test items');
		}
		return response.data.items;
	}

	getRandomExampleItems(scenario: Scenario | number, count: number) {
		const scenarioId =
			typeof scenario === 'number' ? scenario : scenario.id;
		return this.be.examples.items.random.get({
			query: { scenarioId, count },
		});
	}

	async getExample(id: number) {
		const example = await this.be.examples.item({ id }).get();
		const exampleData = example.data?.item;
		if (!exampleData) return null;
		return Object.assign(new ExampleObj(exampleData), exampleData);
	}

	uploadExampleFiles(exampleId: number, files: File[]) {
		if (!files.length) return Promise.resolve(null);
		return this.be.examples
			.item({ id: exampleId.toString() })
			.files.post({ files });
	}

	deleteExampleItem(id: number) {
		return this.be.examples.item({ id: id.toString() }).delete();
	}

	updateExample(
		id: number,
		data: typeof ExampleInputUpdate.static & {
			fileURLs?: string[];
			filesToDeleteIds?: number[];
		},
	) {
		return this.be.examples.item({ id: id.toString() }).put(data);
	}

	generateExamples(
		scenario: Scenario | number,
		prompt: string,
		count: number,
		modelSelection: ModelSelection,
	) {
		if (modelSelection === 'null')
			throw new Error('Model selection is required');
		const scenarioId =
			typeof scenario === 'number' ? scenario : scenario.id;
		return this.be.examples.generate.post({
			scenarioId,
			prompt,
			count,
			modelId: modelSelection.modelId,
			variantId: modelSelection.variantId,
			modelName: modelSelection.modelName,
		});
	}

	deleteAllExamples(scenario: Scenario | number) {
		const scenarioId =
			typeof scenario === 'number' ? scenario : scenario.id;
		return this.be.examples.items({ scenarioId }).delete();
	}
}

export type Example = Awaited<
	ReturnType<ExamplesConnector['getExampleItems']>
>[number];

export type ExampleWithoutFiles = Omit<Example, 'files'>;

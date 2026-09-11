import {
	Component,
	inject,
	ChangeDetectionStrategy,
	input,
	signal,
	resource,
} from '@angular/core';
import { ExamplesConnector } from './examples.connector';
import { AntDesignComponents } from '@admin/shared/ant-design.imports';
import { Example } from '@prisma/index';
import type { ScenariosService } from '../../../scenarios.service';
import { RouterModule } from '@angular/router';
import { NzModalService } from 'ng-zorro-antd/modal';
import { ExampleComponent } from './example/example.component';
import { ExampleImporterComponent } from './example-importer/example-importer.component';
import { ImportConfig } from '../../scenario.types';
import type { JsonObject } from '@prisma/runtime/library';
import { NzDropDownModule } from 'ng-zorro-antd/dropdown';
import { ExampleAiCreatorService } from './example-ai-creator/example-ai-creator.service';
import { NzMessageService } from 'ng-zorro-antd/message';

type ScenarioType = Awaited<ReturnType<ScenariosService['getScenario']>> & {
	examples: (Example & { files: { filename: string }[] })[];
};

@Component({
	selector: 'app-examples',
	templateUrl: './examples.component.html',
	styleUrl: './examples.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [...AntDesignComponents, RouterModule, NzDropDownModule],
})
export class ExamplesComponent {
	isSimpleAddModalVisible = signal(false);
	scenario = input<ScenarioType | null>();
	examples = resource({
		params: () => ({ scenario: this.scenario() }),
		loader: ({ params }) => {
			console.log(params);
			if (!params.scenario) return Promise.resolve([]);
			return this.connector.getExampleItems(params.scenario.id);
		},
	});
	loading = signal(false);
	private connector = inject(ExamplesConnector);
	private aiExamplesCreator = inject(ExampleAiCreatorService);
	private modal = inject(NzModalService);
	private message = inject(NzMessageService);

	ngOnInit(): void {
		this.loading.set(true);
		this.examples.reload();
		this.loading.set(false);
	}

	async onSimpleAddConfirm(instance: ExampleComponent) {
		if (!instance.isValidInput() || !instance.isValidOutput()) return false;
		const scenario = this.scenario();
		if (!scenario) return false;

		let expectedOutput: string | JsonObject | null = null;
		switch (instance.expectedOutputType()) {
			case 'JSON':
				expectedOutput = instance.expectedOutput();
				break;
			case 'STRING':
				expectedOutput = instance.expectedOutputText();
				break;
			case 'ENUM':
				expectedOutput = instance.expectedOutputEnumVal();
				break;
		}
		const created = await this.connector.addNewExampleItem(
			scenario.id,
			instance.getInputData(),
			instance.assetUrls(),
			instance.expectedOutputType(),
			expectedOutput,
		);
		const createdId = created.data?.item?.id;
		if (!createdId) {
			this.message.error('Failed to create example');
			return false;
		}
		await instance.uploadPendingFiles(createdId);
		this.examples.reload();
		return true;
	}

	async onImportConfirm(file?: File, text?: string, config?: ImportConfig) {
		this.loading.set(true);
		try {
			const response = await this.connector.importExamples(
				this.scenario()!, file, text, config,
			);
			if (response.error || !response.data) {
				const value = response.error?.value;
				throw new Error(typeof value === 'object' && value !== null && 'message' in value
					? String(value.message) : 'Import failed. Check the mapping and scenario output schema.');
			}
			this.examples.reload();
			this.message.success(`Imported ${response.data.items.count} examples.`);
			return true;
		} finally {
			this.loading.set(false);
		}
	}

	async deleteItem(id: number) {
		await this.connector.deleteExampleItem(id);
		this.examples.reload();
	}

	addSimple() {
		const modal = this.modal.create<ExampleComponent>({
			nzTitle: 'Simple add',
			nzContent: ExampleComponent,
			// nzViewContainerRef: this.viewContainerRef,
			nzData: {
				scenarioId: this.scenario()?.id,
			},
			nzOnOk: (instance) => this.onSimpleAddConfirm(instance),
			// nzFooter: [
			//   {
			// 	label: 'change component title from outside',
			// 	onClick: componentInstance => {
			// 	  componentInstance!.content = 'title in inner component is changed';
			// 	}
			//   }
			// ]
		});
		// const instance = modal.getContentComponent();
		modal.afterOpen.subscribe(() => console.log('[afterOpen] emitted!'));
		// Return a result when closed
		modal.afterClose.subscribe((result) =>
			console.log('[afterClose] The result is:', result),
		);
	}

	importExamples() {
		const modal = this.modal.create<ExampleImporterComponent>({
			nzTitle: 'Import examples',
			nzContent: ExampleImporterComponent,
			nzWidth: 900,
			nzOkText: 'Import examples',
			// nzViewContainerRef: this.viewContainerRef,
			nzData: {
				scenarioId: this.scenario()?.id,
			},
			nzOnOk: async (instance) => {
				instance.submitError.set('');
				if (!instance.canImport()) {
					instance.submitError.set('Choose valid data and resolve the preview errors before importing.');
					return false;
				}
				try {
					return await this.onImportConfirm(
						instance.sourceMode() === 'file' ? instance.file() ?? undefined : undefined,
						instance.sourceMode() === 'text' ? instance.rawStringData() : undefined,
						instance.config(),
					);
				} catch (error) {
					instance.submitError.set((error as Error).message);
					return false;
				}
			},
		});
		modal.afterOpen.subscribe(() => console.log('[afterOpen] emitted!'));
		modal.afterClose.subscribe((result) =>
			console.log('[afterClose] The result is:', result),
		);
	}

	async createExamplesWithAI() {
		const scenario = this.scenario();
		if (!scenario) return;
		const added = await this.aiExamplesCreator.createExamplesWithAI(
			scenario,
			[], // TODO: selection
		);
		if (!added) return;
		this.examples.reload();
		this.message.success(`${added} examples added successfully using AI.`);
	}

	getExamplePreview(example: Example) {
		if (typeof example.inputData !== 'object') return example.inputData;
		if (Array.isArray(example.inputData))
			return example.inputData.join(', ');
		if (example.inputData?.['text']) return example.inputData['text'];
		if (example.inputData?.['json'])
			return JSON.stringify(example.inputData['json']);
		return example.inputData == null ? '' : JSON.stringify(example.inputData);
	}

	getFileNames(files: ScenarioType['examples'][number]['files']): string {
		console.log(files, files.map((f) => f.filename).join(', '));
		return files.map((f) => f.filename).join(', ');
	}

	async deleteAllExamples() {
		const scenarioId = this.scenario()?.id;
		if (!scenarioId) return;
		this.loading.set(true);
		await this.connector.deleteAllExamples(scenarioId);
		this.examples.reload();
		this.loading.set(false);
	}
}

import {
	Component,
	inject,
	ChangeDetectionStrategy,
	input,
	signal,
	resource,
} from '@angular/core';
import { ExamplesService } from './examples.service';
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
			return this.service.getExampleItems(params.scenario.id);
		},
	});
	loading = signal(false);
	private service = inject(ExamplesService);
	private modal = inject(NzModalService);

	ngOnInit(): void {
		this.loading.set(true);
		this.examples.reload();
		this.loading.set(false);
	}

	async onSimpleAddConfirm(instance: ExampleComponent) {
		const scenario = this.scenario();
		if (!scenario) return;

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
		await this.service.addNewExampleItem(
			scenario.id,
			instance.content(),
			instance.assetUrls(),
			instance.expectedOutputType(),
			expectedOutput,
		);
		this.examples.reload();
	}

	async onImportConfirm(file?: File, text?: string, config?: ImportConfig) {
		this.loading.set(true);
		await this.service.importExamples(this.scenario()!, file, text, config);
		this.examples.reload();
		this.loading.set(false);
	}

	async deleteItem(id: number) {
		await this.service.deleteExampleItem(id);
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
			// nzViewContainerRef: this.viewContainerRef,
			nzData: {
				scenarioId: this.scenario()?.id,
			},
			nzOnOk: (instance) => {
				const file = instance.file();
				const config = instance.config();
				const text = instance.rawStringData();
				this.onImportConfirm(
					file || undefined,
					text || undefined,
					config || undefined,
				);
			},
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

	getExamplePreview(example: Example) {
		if (typeof example.inputData !== 'object') return example.inputData;
		if (Array.isArray(example.inputData))
			return example.inputData.join(', ');
		if (example.inputData?.['text']) return example.inputData['text'];
		if (example.inputData?.['json'])
			return JSON.stringify(example.inputData['json']);
		return '';
	}

	getFileNames(files: ScenarioType['examples'][number]['files']): string {
		console.log(files, files.map((f) => f.filename).join(', '));
		return files.map((f) => f.filename).join(', ');
	}

	async deleteAllExamples() {
		const scenarioId = this.scenario()?.id;
		if (!scenarioId) return;
		this.loading.set(true);
		await this.service.deleteAllExamples(scenarioId);
		this.examples.reload();
		this.loading.set(false);
	}
}

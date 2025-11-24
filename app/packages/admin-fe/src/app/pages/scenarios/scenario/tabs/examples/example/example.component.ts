import {
	Component,
	ChangeDetectionStrategy,
	signal,
	inject,
	computed,
} from '@angular/core';
import { AntDesignComponents } from '@admin/shared/ant-design.imports';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink, RouterModule } from '@angular/router';
import { ExamplesService } from '../examples.service';
import { JsonValue } from '@prisma/runtime/library';
import { RadioGroupPrefDirective } from '@admin/shared/directives';
import { OutputFormComponent } from './output-form/output-form.component';
import { OutputJsonCodeEditorComponent } from './output-json-code-editor/output-json-code-editor.component';
import { ScenariosService } from '@admin/pages/scenarios/scenarios.service';
import { isOutputSchemaObject } from '@admin/pages/scenarios/output-schema.type';
import type { $Enums, Asset } from '@prisma/index';
import type { JsonObject } from '@prisma/runtime/library';
import { NZ_MODAL_DATA } from 'ng-zorro-antd/modal';
import { NzMessageService } from 'ng-zorro-antd/message';

@Component({
	selector: 'app-example',
	templateUrl: './example.component.html',
	styleUrl: './example.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		...AntDesignComponents,
		FormsModule,
		RadioGroupPrefDirective,
		OutputFormComponent,
		OutputJsonCodeEditorComponent,
		RouterModule,
	],
})
export class ExampleComponent {
	data = inject<{ scenarioId: number }>(NZ_MODAL_DATA, {
		optional: true,
	});
	example = signal<Awaited<ReturnType<ExamplesService['getExample']>> | null>(
		null,
	);
	defineOutputSchema = signal(false);
	jsonSchemaEntryMode = signal<'JSON' | 'FORM'>('JSON');
	readonly TYPE_LS_KEY = 'type';
	content = signal('');
	assetUrls = signal<string[]>([]);
	existingAssets = signal<Asset[]>([]);
	inputType = signal<'text' | 'json'>('text');
	scenario = signal<Awaited<
		ReturnType<ScenariosService['getScenario']>
	> | null>(null);
	expectedOutput = signal<JsonObject | null>(null);
	expectedOutputText = signal<string | null>(null);
	isSeparatePage = signal(false);
	validJSONCodeEditorOutput = signal(false);
	expectedOutputType = signal<$Enums.OutputType | null>(null);
	isValidOutput = computed(() => {
		const expectedOutputType = this.expectedOutputType();

		const isValidWithCodeEditor =
			this.validJSONCodeEditorOutput() &&
			expectedOutputType === 'JSON' &&
			this.jsonSchemaEntryMode() === 'JSON' &&
			!!this.expectedOutput();
		const isValidWithForm =
			expectedOutputType === 'JSON' &&
			this.jsonSchemaEntryMode() === 'FORM' &&
			!!this.expectedOutput();
		const isValidWithString =
			expectedOutputType === 'STRING' && !!this.expectedOutputText();
		const isValidWithNull = expectedOutputType === null;
		return (
			isValidWithCodeEditor ||
			isValidWithForm ||
			isValidWithString ||
			isValidWithNull
		);
	});

	expectedOutputSchema = computed(() => {
		const JSONVal = this.scenario()?.expectedOutputSchema;
		console.log('JSONVal', JSONVal, isOutputSchemaObject(JSONVal));
		return isOutputSchemaObject(JSONVal) ? JSONVal : null;
	});

	private scenarioService = inject(ScenariosService);
	private exampleService = inject(ExamplesService);
	private route = inject(ActivatedRoute);
	private messages = inject(NzMessageService);

	constructor() {
		this.route.params.subscribe(async (params) => {
			this.isSeparatePage.set(!!params['exampleId']);
			await this.getScenario(
				this.data?.scenarioId || params['scenarioId'],
			);
			if (!this.scenario() || !this.isSeparatePage()) return;
			this.getExample(params['exampleId']);
		});
	}

	setType(type: 'text' | 'json') {
		this.inputType.set(type);
		localStorage.setItem(this.TYPE_LS_KEY, type);
	}

	ngOnInit(): void {
		this.inputType.set(
			(localStorage.getItem(this.TYPE_LS_KEY) as 'text' | 'json') ||
				'text',
		);
	}

	addAssetUrl() {
		this.assetUrls.update((urls) => [...urls, '']);
	}

	removeAssetUrl(index: number) {
		this.assetUrls.update((urls) => urls.filter((_, i) => i !== index));
	}

	async getScenario(id: string) {
		const scenario = await this.scenarioService.getScenario(id);
		if (!scenario) return;
		this.scenario.set(scenario);
		const scenarioExpectedOutputType = this.scenario()?.expectedOutputType;
		if (!!scenarioExpectedOutputType) {
			this.expectedOutputType.set(scenarioExpectedOutputType);
		}
	}

	async getExample(id: string) {
		const example = await this.exampleService.getExample(Number(id));
		if (!example) return;
		this.example.set(example);
		this.expectedOutputType.set(example.expectedOutputType);

		console.log('his.expectedOutputType', this.expectedOutputType());
		if (typeof example.inputData === 'string') {
			this.content.set(example.inputData);
			this.inputType.set('text');
		}
		if (
			example.inputData &&
			!Array.isArray(example.inputData) &&
			typeof example.inputData === 'object'
		) {
			console.log(example.inputData);
			if (
				Object.keys(example.inputData).includes('text') &&
				Object.keys(example.inputData).length === 1
			) {
				this.content.set(example.inputData['text'] + '');
				console.log('text', this.content());
				this.inputType.set('text');
			} else {
				console.log('json');
				this.content.set(JSON.stringify(example.inputData));
				this.inputType.set('json');
			}
		}
		if (example.expectedOutputType && example.expectedOutput) {
			this.defineOutputSchema.set(true);
			if (example.expectedOutputType === 'JSON') {
				this.expectedOutput.set(example.expectedOutput as JsonObject);
			}
			if (example.expectedOutputType === 'STRING') {
				let text: string | null = null;

				if (
					typeof example.expectedOutput === 'object' &&
					example.expectedOutput &&
					'text' in example.expectedOutput
				) {
					const textValue = example.expectedOutput['text'];
					text =
						typeof textValue === 'string'
							? textValue
							: String(textValue);
				} else if (typeof example.expectedOutput === 'string') {
					text = example.expectedOutput;
				} else if (typeof example.expectedOutput === 'number') {
					text = example.expectedOutput.toString();
				} else if (example.expectedOutput != null) {
					text = String(example.expectedOutput);
				}

				this.expectedOutputText.set(text || '');
			}
		}
		// this.assetUrls.set(
		// 	example.files
		// 		.map((file) => file.sourceUrl)
		// 		.filter((url) => url !== null)
		// );
		this.existingAssets.set(example.files);
	}

	async save() {
		const exampleId = this.example()?.id;
		if (!exampleId) return;
		const inputData =
			this.inputType() === 'text'
				? this.content()
				: JSON.parse(this.content());
		const expectedOutput =
			this.expectedOutputType() === 'JSON'
				? this.expectedOutput()
				: this.expectedOutputText();
		await this.exampleService.updateExample(exampleId, {
			inputData,
			filesToDeleteIds: this.example()
				?.files.map((f) => f.id)
				.filter(
					(id) =>
						!this.existingAssets()
							.map((a) => a.id)
							.includes(id),
				),
			fileURLs: this.assetUrls(),
			expectedOutput,
			expectedOutputType: this.expectedOutputType() || undefined,
		});
		this.messages.success('Example saved successfully');
	}

	removeAsset(id: number) {
		this.existingAssets.update((assets) =>
			assets.filter((a) => a.id !== id),
		);
	}

	openUrl(url: string | null, event: MouseEvent) {
		event.preventDefault();
		if (!url) return;
		// open in small popup native window
		window.open(url, '_blank', 'width=600,height=600');
	}
}

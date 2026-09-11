import {
	Component,
	ChangeDetectionStrategy,
	signal,
	inject,
	computed,
	effect,
	viewChild,
	TemplateRef,
} from '@angular/core';
import { AntDesignComponents } from '@admin/shared/ant-design.imports';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ExamplesConnector } from '../examples.connector';
import { RadioGroupPrefDirective } from '@admin/shared/directives';
import { OutputFormComponent } from './output-form/output-form.component';
import { OutputJsonCodeEditorComponent } from './output-json-code-editor/output-json-code-editor.component';
import { ScenariosService } from '@admin/pages/scenarios/scenarios.service';
import {
	isEnum,
	isObject,
	isOutputSchemaObject,
} from '@admin/pages/scenarios/output-schema.type';
import type { $Enums, Asset } from '@prisma/index';
import type { JsonObject } from '@prisma/runtime/library';
import {
	NZ_MODAL_DATA,
	NzModalModule,
	NzModalRef,
	NzModalService,
} from 'ng-zorro-antd/modal';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzSelectModule } from 'ng-zorro-antd/select';
import type { OutputSchema } from '@be/types/output-schema';
import { asOutputSchema } from '@be/types/output-schema-sanitize';
import { TagsMultiStringInput } from '@admin/shared/components/tags-multi-string-input/tags-multi-string-input';
import { NzUploadFile, NzUploadModule } from 'ng-zorro-antd/upload';
import { EdenConfigService } from '@admin/shared/eden.config';
import { parseInputContent } from './input-content';

import {
	ALLOWED_ASSET_MIME_TYPES,
	isSupportedAssetMimeType,
} from '@be/types/attachments';

const MAX_ASSET_SIZE_BYTES = 20 * 1024 * 1024;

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
		NzSelectModule,
		TagsMultiStringInput,
		NzModalModule,
		NzUploadModule,
	],
})
export class ExampleComponent {
	data = inject<{ scenarioId: number }>(NZ_MODAL_DATA, {
		optional: true,
	});
	example = signal<Awaited<
		ReturnType<ExamplesConnector['getExample']>
	> | null>(null);
	defineOutputSchema = signal(false);
	jsonSchemaEntryMode = signal<'JSON' | 'FORM'>('JSON');
	readonly TYPE_LS_KEY = 'type';
	content = signal('');
	assetUrls = signal<string[]>([]);
	existingAssets = signal<Asset[]>([]);
	pendingFiles = signal<File[]>([]);
	readonly acceptedFileTypes = ALLOWED_ASSET_MIME_TYPES.join(',');
	inputType = signal<'text' | 'json'>('text');
	readonly jsonInputPlaceholder = '{"city": "Dopiewo", "results": [{"title": "Gminna Biblioteka Publiczna i Centrum Kultury"}]}';
	inputError = computed(() => {
		try {
			parseInputContent(this.content(), this.inputType());
			return '';
		} catch (error) {
			return (error as Error).message;
		}
	});
	isValidInput = computed(() => !this.inputError() && (
		!!this.content().length || !!this.pendingFiles().length ||
		!!this.assetUrls().length || !!this.existingAssets().length
	));
	scenario = signal<Awaited<
		ReturnType<ScenariosService['getScenario']>
	> | null>(null);
	expectedOutput = signal<JsonObject | null>(null);
	expectedOutputText = signal<string | null>(null);
	expectedOutputEnumVal = signal<string | null>(null);
	isSeparatePage = signal(false);
	validJSONCodeEditorOutput = signal(false);
	expectedOutputType = signal<$Enums.InputOutputType | null>(null);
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
		const isValidWithEnum =
			expectedOutputType === 'ENUM' && !!this.expectedOutputEnumVal();
		const isValidWithNull = expectedOutputType === null;
		return (
			isValidWithCodeEditor ||
			isValidWithForm ||
			isValidWithString ||
			isValidWithEnum ||
			isValidWithNull
		);
	});

	/**
	 * The scenario's schema, in the dialect, for the editors below.
	 *
	 * Normalized rather than used as stored: a scenario may hold plain JSON
	 * Schema (TypeBox output, an `anyOf` union), and both the form and the JSON
	 * editor read `type` off every node. Without this they fall back to "string"
	 * for anything they do not recognise, which is how a nullable integer came to
	 * be linted as a string.
	 */
	expectedOutputSchema = computed(() => {
		const schema = asOutputSchema(this.scenario()?.expectedOutputSchema);
		return schema && isOutputSchemaObject(schema) ? schema : null;
	});

	private scenarioService = inject(ScenariosService);
	private exampleService = inject(ExamplesConnector);
	private route = inject(ActivatedRoute);
	private messages = inject(NzMessageService);
	private modal = inject(NzModalService);
	private edenConfig = inject(EdenConfigService);
	readonly nzModalRef = inject(NzModalRef, { optional: true });

	private editEnumTpl = viewChild<TemplateRef<unknown>>('editEnumTpl');

	constructor() {
		this.route.params.subscribe(async (params) => {
			this.isSeparatePage.set(!!params['exampleId']);
			await this.getScenario(
				this.data?.scenarioId || params['scenarioId'],
			);
			if (!this.scenario() || !this.isSeparatePage()) return;
			this.getExample(params['exampleId']);
		});

		effect(() => {
			if (this.scenario()?.expectedOutputType) {
				this.defineOutputSchema.set(true);
			}
		});

		effect(() => {
			if (!this.nzModalRef) return;
			let disable = false;

			const isOutputDefinedOnScenario =
				!!this.scenario()?.expectedOutputType;

			if (isOutputDefinedOnScenario && !this.defineOutputSchema())
				disable = true;
			if (!this.isValidOutput()) disable = true;
			if (!this.isValidInput()) disable = true;

			this.nzModalRef.updateConfig({
				nzOkDisabled: disable,
			});
		});
	}

	setType(type: 'text' | 'json') {
		this.inputType.set(type);
		localStorage.setItem(this.TYPE_LS_KEY, type);
	}

	getInputData() {
		return parseInputContent(this.content(), this.inputType());
	}

	formatInputJSON() {
		if (this.inputType() === 'json' && !this.inputError()) {
			this.content.set(JSON.stringify(this.getInputData(), null, 2));
		}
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

	// nz-upload calls this per selected file; returning false keeps the file
	// local so we can upload it once the example itself exists.
	beforeUpload = (file: NzUploadFile): boolean => {
		const raw = (file as NzUploadFile & { originFileObj?: File })
			.originFileObj as File | undefined;
		const actualFile = raw ?? (file as unknown as File);
		if (!isSupportedAssetMimeType(actualFile.type)) {
			this.messages.error(
				`${actualFile.name}: only images (PNG, JPEG, WEBP, GIF) and PDF files are supported`,
			);
			return false;
		}
		if (actualFile.size > MAX_ASSET_SIZE_BYTES) {
			this.messages.error(`${actualFile.name} is larger than 20MB`);
			return false;
		}
		this.pendingFiles.update((files) => [...files, actualFile]);
		return false;
	};

	removePendingFile(index: number) {
		this.pendingFiles.update((files) =>
			files.filter((_, i) => i !== index),
		);
	}

	async uploadPendingFiles(exampleId: number) {
		const files = this.pendingFiles();
		if (!files.length) return;
		await this.exampleService.uploadExampleFiles(exampleId, files);
		this.pendingFiles.set([]);
	}

	getAssetUrl(asset: Asset): string | null {
		if (asset.storageKey) {
			return `${this.edenConfig.baseUrl}/uploads/${encodeURIComponent(asset.storageKey)}`;
		}
		return asset.sourceUrl;
	}

	formatFileSize(bytes: number): string {
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}

	async getScenario(id: string) {
		const scenario = await this.scenarioService.getScenario(id);
		if (!scenario) return;
		this.scenario.set(scenario);
		const scenarioExpectedOutputType = this.scenario()?.expectedOutputType;
		if (scenarioExpectedOutputType) {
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
				typeof example.inputData['text'] === 'string' &&
				Object.keys(example.inputData).length === 1
			) {
				this.content.set(example.inputData['text'] + '');
				console.log('text', this.content());
				this.inputType.set('text');
			} else {
				console.log('json');
				this.content.set(JSON.stringify(example.inputData, null, 2));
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
			if (example.expectedOutputType === 'ENUM') {
				this.expectedOutputEnumVal.set(
					example.expectedOutput as string,
				);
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
		if (!this.isValidInput() || !this.isValidOutput()) return;
		const exampleId = this.example()?.id;
		if (!exampleId) return;
		const inputData = this.getInputData();
		let expectedOutput: string | JsonObject | null = null;
		switch (this.expectedOutputType()) {
			case 'JSON':
				expectedOutput = this.expectedOutput();
				break;
			case 'STRING':
				expectedOutput = this.expectedOutputText();
				break;
			case 'ENUM':
				expectedOutput = this.expectedOutputEnumVal();
				break;
		}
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
		await this.uploadPendingFiles(exampleId);
		this.assetUrls.set([]);
		await this.getExample(exampleId.toString());
		this.messages.success('Example saved successfully');
	}

	removeAsset(id: number) {
		this.existingAssets.update((assets) =>
			assets.filter((a) => a.id !== id),
		);
	}

	getEnumVals(path: string[] = []): string[] {
		const schema = this.scenario()?.expectedOutputSchema;
		if (isEnum(schema)) return schema.enum;
		if (!isOutputSchemaObject(schema)) return [];
		let obj: OutputSchema | undefined | null = schema;
		for (const pathEl of path) {
			if (!obj || !('properties' in obj) || !obj.properties) continue;
			obj = obj.properties[pathEl];
		}
		if (isEnum(obj)) {
			return obj.enum;
		}
		return [];
	}

	openUrl(url: string | null, event: MouseEvent) {
		event.preventDefault();
		if (!url) return;
		// open in small popup native window
		window.open(url, '_blank', 'width=600,height=600');
	}

	openEnumValuesModal() {
		const scenario = this.scenario();
		if (!scenario) return;
		if (!isEnum(scenario.expectedOutputSchema)) {
			scenario.expectedOutputSchema = {
				type: 'string',
				enum: [],
			};
		}
		this.modal.create({
			nzTitle: 'Edit enum values',
			nzContent: this.editEnumTpl(),
			nzOnOk: () => this.onUpdateEnums(),
			nzMaskClosable: true,
			nzClosable: true,
		});
	}

	onUpdateEnums() {
		const scenario = this.scenario();
		if (!scenario) return;
		this.scenarioService.updateScenario(scenario.id, scenario);
		// check if example is using enum and if current expectedOutputEnumVal is still valid
		if (
			this.expectedOutputType() === 'ENUM' &&
			!this.getEnumVals().includes(this.expectedOutputEnumVal() || '')
		) {
			this.expectedOutputEnumVal.set(null);
		}
	}

	isObject = isObject;
	isEnum = isEnum;
}

import {
	Component,
	ChangeDetectionStrategy,
	signal,
	viewChild,
	effect,
	output,
	input,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzFormModule } from 'ng-zorro-antd/form';
import {
	EditorOptions,
	NzCodeEditorModule,
	NzCodeEditorComponent,
} from 'ng-zorro-antd/code-editor';
import { NzResizableModule, NzResizeEvent } from 'ng-zorro-antd/resizable';
import type { OutputSchemaObject } from '@be/modules/examples/model';

@Component({
	selector: 'app-output-schema-json-code-editor',
	templateUrl: './output-schema-json-code-editor.component.html',
	styleUrl: './output-schema-json-code-editor.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [FormsModule, NzFormModule, NzCodeEditorModule, NzResizableModule],
})
export class OutputSchemaJsonCodeEditorComponent {
	outputSchema = input<OutputSchemaObject | null>(null);
	outputSchemaChange = output<OutputSchemaObject | null>();
	outputSchemaString = signal('');
	valid = output<boolean>();
	editorOption: EditorOptions = {
		language: 'json',
		theme: 'vs-dark',
		autoClosingQuotes: 'always',
		automaticLayout: true,
		minimap: { enabled: false },
		scrollBeyondLastLine: false,
	};

	editorWidth = signal(600);
	editorHeight = signal(200);
	id = -1;

	editorErrors = signal<string[]>([]);

	// Dynamic schema configuration
	currentSchema = signal<any>(null);

	outputSchemaJSONEditor = viewChild<NzCodeEditorComponent>(
		'outputSchemaJSONEditor',
	);

	private isUpdatingFromInput = false;
	private initialized = false;

	constructor() {
		// Sync output schema with editor content (only when schema changes externally)
		effect(() => {
			if (this.initialized) return;
			console.log('effect');
			const outputSchemaValue = this.outputSchema();

			if (outputSchemaValue !== null && !this.isUpdatingFromInput) {
				const jsonString =
					typeof outputSchemaValue === 'string'
						? outputSchemaValue
						: JSON.stringify(outputSchemaValue, null, 2);

				// Only update if the content is actually different
				console.log(
					'this.outputSchemaString():',
					this.outputSchemaString(),
				);
				console.log('jsonString:', jsonString);
				if (this.outputSchemaString() !== jsonString) {
					this.outputSchemaString.set(
						outputSchemaValue
							? typeof outputSchemaValue === 'string'
								? outputSchemaValue
								: JSON.stringify(outputSchemaValue, null, 2)
							: '',
					);
					this.isUpdatingFromInput = true;
					this.outputSchemaString.set(jsonString);

					// Update the editor content if it exists
					const editor = this.outputSchemaJSONEditor();
					if (editor) {
						const editorInstance = editor['editorInstance'];
						if (
							editorInstance &&
							editorInstance.getValue() !== jsonString
						) {
							editorInstance.setValue(jsonString);
						}
					}

					setTimeout(() => {
						this.isUpdatingFromInput = false;
					}, 0);
				}
			}
			this.initialized = true;
		});
	}

	private createDynamicSchema() {
		// Define the JSON Schema meta-schema with conditional properties based on type
		return {
			type: 'object',
			required: ['type'],
			properties: {
				type: {
					type: 'string',
					enum: [
						'string',
						'number',
						'boolean',
						'object',
						'array',
						'enum',
					],
					description: 'The type of the value',
				},
			},
			allOf: [
				{
					if: { properties: { type: { const: 'object' } } },
					then: {
						properties: {
							type: true,
							properties: {
								type: 'object',
								description: 'Properties for object type',
								patternProperties: {
									'^.*$': { $ref: '#' },
								},
								additionalProperties: false,
							},
							required: {
								type: 'array',
								items: { type: 'string' },
								description:
									'Required properties for object type',
							},
						},
						additionalProperties: false,
					},
				},
				{
					if: { properties: { type: { const: 'array' } } },
					then: {
						properties: {
							type: true,
							items: {
								$ref: '#',
								description: 'Schema for array items',
							},
						},
						additionalProperties: false,
					},
				},
				{
					if: { properties: { type: { const: 'number' } } },
					then: {
						properties: {
							type: true,
							min: {
								type: 'number',
								description: 'Minimum value for number type',
							},
							max: {
								type: 'number',
								description: 'Maximum value for number type',
							},
						},
						additionalProperties: false,
					},
				},
				{
					if: {
						properties: { type: { enum: ['string', 'boolean'] } },
					},
					then: {
						properties: {
							type: true,
						},
						additionalProperties: false,
					},
				},
				// Add to the allOf array:
				{
					if: { properties: { type: { const: 'enum' } } },
					then: {
						properties: {
							type: true,
							enum: {
								type: 'array',
								items: { type: 'string' },
								description: 'Allowed values for enum type',
								minItems: 1,
							},
						},
						additionalProperties: false,
					},
				},
			],
			description: 'JSON Schema definition with type-specific properties',
		};
	}

	onEditorInit(editor: NzCodeEditorComponent['editorInstance']) {
		// This method will be called when editor is initialized
		console.log('Editor initialized:', editor);

		if (editor && (window as any).monaco) {
			const monaco = (window as any).monaco;

			// Set up JSON Schema validation for this specific editor
			const schema = this.createDynamicSchema();
			console.log('Setting up schema:', schema);

			// Get the model URI for this specific editor
			const model = editor.getModel();
			const modelUri = model
				? model.uri.toString()
				: 'inmemory://model/1';

			// Configure JSON diagnostics with schema validation
			monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
				validate: true,
				allowComments: false,
				schemas: [
					{
						uri: 'http://json-schema.org/output-schema',
						fileMatch: [modelUri, '*'], // Match this specific model and all others
						schema: schema,
					},
				],
			});

			// Force validation by updating the model
			setTimeout(() => {
				if (model) {
					const currentValue = model.getValue();
					model.setValue(currentValue);
				}
			}, 100);
		}

		// Set up error monitoring and content change detection
		if (editor) {
			editor.onDidChangeModelDecorations(() => {
				const model = editor.getModel();
				if (model) {
					const markers = (
						window as any
					).monaco?.editor.getModelMarkers({ resource: model.uri });
					if (markers && markers.length > 0) {
						const errors = markers.map(
							(marker: any) =>
								`Line ${marker.startLineNumber}: ${marker.message}`,
						);
						this.editorErrors.set(errors);
					} else {
						this.editorErrors.set([]);
					}
					this.valid.emit(this.editorErrors().length === 0);
				}
			});

			// Listen for content changes and emit them
			editor.onDidChangeModelContent(() => {
				if (!this.isUpdatingFromInput) {
					const model = editor.getModel();
					if (model) {
						const content = model.getValue();
						this.outputSchemaString.set(content);
						this.emitSchemaChange(content);
					}
				}
			});
		}
	}

	private emitSchemaChange(content: string) {
		try {
			const parsedSchema = JSON.parse(content);
			this.outputSchemaChange.emit(parsedSchema);
		} catch (_) {
			// If JSON is invalid, emit null or the raw string
			this.outputSchemaChange.emit(null);
		}
	}

	onResize({ width, height, direction }: NzResizeEvent): void {
		console.log('width, height, direction', width, height, direction);
		cancelAnimationFrame(this.id);
		this.id = requestAnimationFrame(() => {
			this.editorWidth.set(width!);
			this.editorHeight.set(height!);
		});
	}
}

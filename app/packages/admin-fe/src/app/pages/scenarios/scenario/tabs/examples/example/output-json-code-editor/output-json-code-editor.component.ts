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
import type { JsonValue } from '@prisma/runtime/library';
import { OutputSchema } from '../../../../../output-schema.type';

@Component({
	selector: 'app-output-json-code-editor',
	templateUrl: './output-json-code-editor.component.html',
	styleUrl: './output-json-code-editor.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [FormsModule, NzFormModule, NzCodeEditorModule, NzResizableModule],
})
export class OutputJsonCodeEditorComponent {
	outputSchema = input<OutputSchema | null>(null);
	outputJSON = input<JsonValue | null>(null);
	outputJSONChange = output<JsonValue | null>();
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
			const outputJSONValue = this.outputJSON();

			console.log('outputJSONValue', outputJSONValue);

			if (outputJSONValue !== null && !this.isUpdatingFromInput) {
				const jsonString =
					typeof outputJSONValue === 'string'
						? outputJSONValue
						: JSON.stringify(outputJSONValue, null, 2);

				// Only update if the content is actually different
				console.log(
					'this.outputSchemaString():',
					this.outputSchemaString(),
				);
				console.log('jsonString:', jsonString);
				if (this.outputSchemaString() !== jsonString) {
					this.outputSchemaString.set(
						outputJSONValue
							? typeof outputJSONValue === 'string'
								? outputJSONValue
								: JSON.stringify(outputJSONValue, null, 2)
							: '',
					);
					this.isUpdatingFromInput = true;
					this.outputSchemaString.set(jsonString);

					// Update the editor content if it exists
					const editor = this.outputSchemaJSONEditor();
					if (editor) {
						const editorInstance = (editor as any).editorInstance;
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

		// Watch for outputSchema changes and update editor validation
		effect(() => {
			const schema = this.outputSchema();
			if (schema) {
				this.currentSchema.set(
					this.convertOutputSchemaToJsonSchema(schema),
				);
				this.updateEditorSchema();
			}
		});
	}

	private convertOutputSchemaToJsonSchema(schema: OutputSchema): any {
		const jsonSchema: any = {
			type: this.getJsonSchemaType(schema.type),
		};

		switch (schema.type) {
			case 'string':
				break;
			case 'boolean':
				break;
			case 'number':
				if (schema.min !== undefined) {
					jsonSchema.minimum = schema.min;
				}
				if (schema.max !== undefined) {
					jsonSchema.maximum = schema.max;
				}
				break;
			case 'object':
				jsonSchema.properties = {};
				if (schema.properties) {
					for (const [key, value] of Object.entries(
						schema.properties,
					)) {
						jsonSchema.properties[key] =
							this.convertOutputSchemaToJsonSchema(value);
					}
				}
				if (schema.required && schema.required.length > 0) {
					jsonSchema.required = schema.required;
				}
				jsonSchema.additionalProperties = false;
				break;
			case 'array':
				jsonSchema.items = this.convertOutputSchemaToJsonSchema(
					schema.items,
				);
				break;
		}

		return jsonSchema;
	}

	private getJsonSchemaType(type: string): string {
		switch (type) {
			case 'number':
				return 'number';
			case 'string':
				return 'string';
			case 'boolean':
				return 'boolean';
			case 'object':
				return 'object';
			case 'array':
				return 'array';
			default:
				return 'string';
		}
	}

	private updateEditorSchema() {
		const editor = this.outputSchemaJSONEditor();
		if (editor && (window as any).monaco && this.currentSchema()) {
			const monaco = (window as any).monaco;
			const schema = this.currentSchema();

			// Get the model URI for this specific editor using the same approach as existing code
			const editorInstance = (editor as any).editorInstance;
			const model = editorInstance?.getModel();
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
						fileMatch: [modelUri, '*'],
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
	}

	private createDynamicSchema() {
		// Fallback schema when no outputSchema is provided
		return {
			type: 'object',
			additionalProperties: true,
			description: 'JSON object with any properties',
		};
	}

	onEditorInit(editor: any) {
		// This method will be called when editor is initialized
		console.log('Editor initialized:', editor);

		if (editor && (window as any).monaco) {
			const monaco = (window as any).monaco;

			// Use dynamic schema from outputSchema input or fallback
			const outputSchemaValue = this.outputSchema();
			const schema = outputSchemaValue
				? this.convertOutputSchemaToJsonSchema(outputSchemaValue)
				: this.createDynamicSchema();

			this.currentSchema.set(schema);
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
			this.outputJSONChange.emit(parsedSchema);
		} catch (error) {
			// If JSON is invalid, emit null or the raw string
			this.outputJSONChange.emit(null);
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

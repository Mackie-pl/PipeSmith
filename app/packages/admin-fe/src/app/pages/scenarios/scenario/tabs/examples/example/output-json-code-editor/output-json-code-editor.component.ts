import {
	Component,
	ChangeDetectionStrategy,
	signal,
	viewChild,
	effect,
	output,
	input,
	OnDestroy,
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
import type { OutputSchema } from '@be/types/output-schema';
import {
	asOutputSchema,
	toJsonSchema,
} from '@be/types/output-schema-sanitize';
import {
	registerMonacoJsonSchema,
	unregisterMonacoJsonSchema,
} from '@admin/shared/utils/monaco-json-schema';

@Component({
	selector: 'app-output-json-code-editor',
	templateUrl: './output-json-code-editor.component.html',
	styleUrl: './output-json-code-editor.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [FormsModule, NzFormModule, NzCodeEditorModule, NzResizableModule],
})
export class OutputJsonCodeEditorComponent implements OnDestroy {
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
	/** Model URI this editor registered a lint schema for, to drop on destroy. */
	private registeredModelUri: string | null = null;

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

				// Latch only once a real value has actually been pushed into the
				// editor. Setting this unconditionally meant the very first run -
				// which happens before the example resolves, with outputJSON still
				// null - permanently disabled the sync, so the value arriving a
				// moment later never reached Monaco and the editor stayed empty.
				this.initialized = true;
			}
		});

		// Watch for outputSchema changes and update editor validation
		effect(() => {
			const schema = this.outputSchema();
			if (schema) {
				this.currentSchema.set(this.lintSchemaFor(schema));
				this.updateEditorSchema();
			}
		});
	}

	ngOnDestroy() {
		if (this.registeredModelUri) {
			unregisterMonacoJsonSchema(this.registeredModelUri);
			this.registeredModelUri = null;
		}
	}

	/**
	 * The scenario's schema -> what Monaco lints this example's value against.
	 *
	 * Both steps matter. `asOutputSchema` accepts a schema stored as plain JSON
	 * Schema (TypeBox output and its `anyOf` unions, say) instead of reading a
	 * node it does not understand as a string - which is how `"max": null` under
	 * an `integer | null` union came to be reported as "Expected string".
	 * `toJsonSchema` then translates the dialect back out, so the value the model
	 * is asked for and the value this editor calls valid are the same set.
	 */
	private lintSchemaFor(schema: OutputSchema | null): unknown {
		const normalized = asOutputSchema(schema);
		return normalized ? toJsonSchema(normalized) : this.createDynamicSchema();
	}

	private updateEditorSchema() {
		const editor = this.outputSchemaJSONEditor();
		if (editor && (window as any).monaco && this.currentSchema()) {
			// Get the model URI for this specific editor using the same approach as existing code
			const editorInstance = (editor as any).editorInstance;
			const model = editorInstance?.getModel();
			const modelUri = model
				? model.uri.toString()
				: 'inmemory://model/1';

			this.registeredModelUri = modelUri;
			registerMonacoJsonSchema(modelUri, this.currentSchema());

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
			const schema = this.lintSchemaFor(this.outputSchema());
			this.currentSchema.set(schema);

			// Get the model URI for this specific editor
			const model = editor.getModel();
			const modelUri = model
				? model.uri.toString()
				: 'inmemory://model/1';

			// Scoped to this model - it holds an example's value, and the
			// scenario's own schema editor is linted against the meta-schema.
			this.registeredModelUri = modelUri;
			registerMonacoJsonSchema(modelUri, schema);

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

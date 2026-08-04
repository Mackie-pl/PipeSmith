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
import type { OutputSchema } from '@be/types/output-schema';
import { outputSchemaMetaSchema } from '@be/types/output-schema-meta';
import {
	registerMonacoJsonSchema,
	unregisterMonacoJsonSchema,
} from '@admin/shared/utils/monaco-json-schema';

@Component({
	selector: 'app-output-schema-json-code-editor',
	templateUrl: './output-schema-json-code-editor.component.html',
	styleUrl: './output-schema-json-code-editor.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [FormsModule, NzFormModule, NzCodeEditorModule, NzResizableModule],
})
export class OutputSchemaJsonCodeEditorComponent implements OnDestroy {
	outputSchema = input<OutputSchema | null>(null);
	outputSchemaChange = output<OutputSchema>();
	outputSchemaString = signal('');
	valid = output<boolean>();
	/** Emits the JSON syntax error message while the buffer is unparseable. */
	parseErrorChange = output<string | null>();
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
	parseError = signal<string | null>(null);

	// Dynamic schema configuration
	currentSchema = signal<any>(null);

	outputSchemaJSONEditor = viewChild<NzCodeEditorComponent>(
		'outputSchemaJSONEditor',
	);

	private isUpdatingFromInput = false;
	private initialized = false;
	/**
	 * Captured at init, not read back on destroy: by the time our `ngOnDestroy`
	 * runs the editor is already disposed and `getModel()` returns null.
	 */
	private editorModel: { dispose(): void; isDisposed(): boolean } | null =
		null;
	/** Model URI this editor registered a lint schema for, to drop on destroy. */
	private registeredModelUri: string | null = null;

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

	/**
	 * `nz-code-editor` swaps in its own model and only the editor's original one
	 * is disposed with it. This component is recreated on every Form <-> raw JSON
	 * switch, so without this each switch orphans a model that stays registered
	 * with Monaco.
	 */
	ngOnDestroy() {
		if (this.registeredModelUri) {
			unregisterMonacoJsonSchema(this.registeredModelUri);
			this.registeredModelUri = null;
		}
		if (this.editorModel && !this.editorModel.isDisposed()) {
			this.editorModel.dispose();
		}
		this.editorModel = null;
	}

	onEditorInit(editor: NzCodeEditorComponent['editorInstance']) {
		if (editor && (window as any).monaco) {
			this.editorModel = editor.getModel() as typeof this.editorModel;

			// Get the model URI for this specific editor
			const model = editor.getModel();
			const modelUri = model
				? model.uri.toString()
				: 'inmemory://model/1';

			// Scoped to this model: the example-output editor holds values
			// rather than a schema, and is linted against the scenario's own
			// schema instead.
			this.registeredModelUri = modelUri;
			registerMonacoJsonSchema(modelUri, outputSchemaMetaSchema());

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

			// Publish the starting state so a stale error from a previous mount
			// of this editor cannot outlive it.
			const initialModel = editor.getModel();
			if (initialModel) {
				this.updateParseError(initialModel.getValue());
			}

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
		const parsedSchema = this.updateParseError(content);
		if (parsedSchema === undefined) {
			// Half-typed or half-pasted JSON. Keep the last valid schema: emitting
			// null here would make the parent drop the value the editor is bound
			// to, tearing this component down mid-keystroke.
			return;
		}
		this.outputSchemaChange.emit(parsedSchema);
	}

	/**
	 * Parses `content`, publishing the syntax error (if any) to the parent.
	 * Returns the parsed schema, or `undefined` when the content is not valid JSON.
	 */
	private updateParseError(content: string): OutputSchema | undefined {
		try {
			const parsedSchema = JSON.parse(content) as OutputSchema;
			this.parseError.set(null);
			this.parseErrorChange.emit(null);
			return parsedSchema;
		} catch (error) {
			const message =
				error instanceof Error ? error.message : 'Invalid JSON';
			this.parseError.set(message);
			this.parseErrorChange.emit(message);
			return undefined;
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

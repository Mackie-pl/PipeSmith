import {
	ChangeDetectionStrategy,
	Component,
	computed,
	signal,
} from '@angular/core';
import { JsonPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import {
	csvRows,
	detectImportFormat,
	jsonRecords,
	parseExampleImport,
	parseJsonDocument,
	recordArrayPaths,
	recordFieldPaths,
	suggestJsonOptions,
	type ExampleImportOptions,
	type ImportFormat,
} from '@be/types/example-import';

@Component({
	selector: 'app-example-importer',
	imports: [
		FormsModule,
		JsonPipe,
		NzInputModule,
		NzSelectModule,
		NzSwitchModule,
		NzAlertModule,
	],
	templateUrl: './example-importer.component.html',
	styleUrl: './example-importer.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExampleImporterComponent {
	readonly sourceMode = signal<'file' | 'text'>('file');
	readonly file = signal<File | null>(null);
	readonly fileText = signal('');
	readonly rawStringData = signal('');
	readonly reading = signal(false);
	readonly fileError = signal('');
	readonly submitError = signal('');
	readonly format = signal<ImportFormat>('csv');
	readonly firstRowAsHeader = signal(true);
	readonly separator = signal('');
	readonly recordsPath = signal('');
	readonly inputPath = signal('');
	readonly outputPath = signal<string | null>(null);
	readonly outputType =
		signal<NonNullable<ExampleImportOptions['outputType']>>('auto');
	readonly inputColumn = signal(0);
	readonly outputColumn = signal(1);
	private readVersion = 0;

	readonly source = computed(() =>
		this.sourceMode() === 'file' ? this.fileText() : this.rawStringData(),
	);
	readonly config = computed<ExampleImportOptions>(() => ({
		format: this.format(),
		firstRowAsHeader: this.firstRowAsHeader(),
		separator: this.separator(),
		recordsPath: this.recordsPath(),
		inputPath: this.inputPath(),
		outputPath: this.outputPath(),
		outputType: this.outputType(),
		inputColumn: this.inputColumn(),
		outputColumn: this.outputColumn(),
	}));
	readonly document = computed(() => {
		if (this.format() !== 'json' || !this.source().trim()) return undefined;
		try {
			return parseJsonDocument(this.source());
		} catch {
			return undefined;
		}
	});
	readonly arrayPaths = computed(() => recordArrayPaths(this.document()));
	readonly fieldPaths = computed(() => {
		try {
			return recordFieldPaths(
				jsonRecords(this.document(), this.recordsPath()),
			);
		} catch {
			return [];
		}
	});
	readonly columns = computed(() => {
		if (this.format() !== 'csv') return [];
		try {
			return (csvRows(this.source(), this.config())[0] ?? []).map(
				(cell, index) => ({
					value: index,
					label: `${index + 1}: ${this.firstRowAsHeader() ? cell : `Column ${index + 1}`}`,
				}),
			);
		} catch {
			return [];
		}
	});
	readonly parsed = computed(() => {
		if (!this.source().trim()) return { rows: [], error: '' };
		try {
			return {
				rows: parseExampleImport(this.source(), this.config()),
				error: '',
			};
		} catch (error) {
			return { rows: [], error: (error as Error).message };
		}
	});
	readonly canImport = computed(
		() =>
			(this.sourceMode() === 'text' ||
				(!this.reading() && !this.fileError())) &&
			this.parsed().rows.length > 0,
	);

	setSourceMode(mode: 'file' | 'text') {
		this.sourceMode.set(mode);
		this.fileError.set('');
		this.submitError.set('');
		this.inferOptions(
			this.source(),
			mode === 'file' ? this.file()?.name : undefined,
		);
	}

	setText(text: string) {
		this.rawStringData.set(text);
		this.submitError.set('');
		this.inferOptions(text);
	}

	setFormat(format: ImportFormat) {
		this.format.set(format);
		this.inferMappings();
	}

	setRecordsPath(path: string) {
		this.recordsPath.set(path);
		this.inferMappings(path);
	}

	private inferOptions(text: string, filename?: string) {
		this.format.set(detectImportFormat(text, filename));
		this.recordsPath.set('');
		this.inputPath.set('');
		this.outputPath.set(null);
		this.outputType.set('auto');
		this.inputColumn.set(0);
		this.outputColumn.set(1);
		this.inferMappings();
	}

	private inferMappings(path?: string) {
		if (this.format() !== 'json') return;
		try {
			const options = suggestJsonOptions(
				parseJsonDocument(this.source()),
				path,
			);
			this.recordsPath.set(options.recordsPath ?? '');
			this.inputPath.set(options.inputPath ?? '');
			this.outputPath.set(options.outputPath ?? null);
		} catch {
			/* Preview presents parse/path errors and keeps controls editable. */
		}
	}

	async handleChange(event: Event) {
		const target = event.target as HTMLInputElement;
		const file = target.files?.[0];
		if (!file) return;
		const version = ++this.readVersion;
		this.file.set(file);
		this.fileText.set('');
		this.fileError.set('');
		this.submitError.set('');
		this.reading.set(true);
		try {
			if (file.size > 5 * 1024 * 1024)
				throw new Error('Choose a file of at most 5 MiB.');
			if (!/\.(csv|json)$/i.test(file.name))
				throw new Error('Choose a CSV or JSON file.');
			const text = await file.text();
			if (version !== this.readVersion) return;
			this.fileText.set(text);
			if (this.sourceMode() === 'file')
				this.inferOptions(text, file.name);
		} catch (error) {
			if (version === this.readVersion)
				this.fileError.set((error as Error).message);
		} finally {
			if (version === this.readVersion) this.reading.set(false);
		}
	}
}

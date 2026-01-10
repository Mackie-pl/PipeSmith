import { Component, computed, signal } from '@angular/core';
import { ImportConfig } from '../../../scenario.types';
import { NzUploadChangeParam, NzUploadModule } from 'ng-zorro-antd/upload';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { FormsModule } from '@angular/forms';
import { NzFormModule } from 'ng-zorro-antd/form';
import { CsvPreview } from '../partials/csv-preview/csv-preview';
import { toSignal } from '@angular/core/rxjs-interop';
import { toObservable } from '@angular/core/rxjs-interop';
import { filter, map, switchMap, tap } from 'rxjs/operators';
import { from } from 'rxjs';
import Papa from 'papaparse';

// TODO for now, this only supports CSV files with 2 columns - input & string output.
// next step would be to support several keys for output.

@Component({
	selector: 'app-example-importer',
	imports: [
		NzUploadModule,
		NzSwitchModule,
		FormsModule,
		NzFormModule,
		CsvPreview,
	],
	templateUrl: './example-importer.component.html',
	styleUrl: './example-importer.component.scss',
})
export class ExampleImporterComponent {
	file = signal<File | null>(null);
	fileText = toSignal(
		toObservable(this.file).pipe(
			filter((file) => file !== null),
			switchMap((file) => from(this.readCSV(file))),
		),
	);
	rawStringData = signal<string>('');
	config = signal<ImportConfig | null>(null);

	previewRows = computed(() => {
		const text = this.fileText() || this.rawStringData();
		if (text) return this.textToData(text);
		return null;
	});

	firstRowAsHeader = signal(true);
	// separator = signal(',');
	// quoteChar = signal('"');
	// encoding = signal('utf-8');

	handleChange(event: Event) {
		const target = event.target as HTMLInputElement;
		const file = target.files?.[0];
		console.log(event, target);
		if (!file) return;
		this.file.set(file);
	}

	readCSV(file: File): Promise<string> {
		return new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = (e) => {
				const text = e.target?.result as string;
				// resolve(this.textToData(text));
				resolve(text);
			};
			reader.readAsText(file);
		});
	}

	private textToData(text: string): string[][] {
		// return text
		// 	.replace(/\r\n/g, '\n')
		// 	.replace(/\r/g, '\n')
		// 	.split('\n')
		// 	.filter((line) => line !== '')
		// 	.map((line) => {
		// 		return line.split(',');
		// 	});
		const results = Papa.parse(text, {
			skipEmptyLines: true,
			// header: this.firstRowAsHeader(),
		});
		console.log(results);
		return results.data as any;
	}
}

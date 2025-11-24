import { Component, computed, input } from '@angular/core';
import { NzTableModule } from 'ng-zorro-antd/table';

@Component({
	selector: 'app-csv-preview',
	imports: [NzTableModule],
	templateUrl: './csv-preview.html',
	styleUrl: './csv-preview.scss',
})
export class CsvPreview {
	maxRowsShown = input<number>(3);
	rowsInput = input<string[][] | null>(undefined, { alias: 'rows' });
	firstRowAsHeader = input<boolean>(true);

	headers = computed(() => {
		if (!this.firstRowAsHeader()) return ['Input', 'Output'];
		return this.rowsInput()?.[0];
	});

	rows = computed(() => {
		if (!this.firstRowAsHeader()) return this.rowsInput()?.slice(0);
		return this.rowsInput()?.slice(1);
	});
}

import { Component, Input, ChangeDetectorRef, OnChanges } from '@angular/core';
import { ClassicPreset } from 'rete';
import { KeyValue } from '@angular/common';
import { CommonModule } from '@angular/common';
import { ReteModule } from 'rete-angular-plugin/20';
import { UnsavedChanges } from '../unsaved-changes/unsaved-changes';
import { BaseNode } from '../../custom-models/nodes/base-node';

@Component({
	templateUrl: './input-output-node.component.html',
	styleUrls: ['./input-output-node.component.scss'],
	imports: [ReteModule, CommonModule, UnsavedChanges],
	host: {
		'data-testid': 'node',
		'[class.selected]': 'data.selected',
		'[class.edited]': 'data.isEdited()',
	},
})
export class InputOutputNodeComponent implements OnChanges {
	@Input() data!: BaseNode & { isEdited: () => boolean };
	@Input() emit!: (data: any) => void;
	@Input() rendered!: () => void;

	seed = 0;

	constructor(private cdr: ChangeDetectorRef) {
		this.cdr.detach();
	}

	ngOnChanges(): void {
		this.cdr.detectChanges();
		requestAnimationFrame(() => this.rendered());
		this.seed++; // force render sockets
	}

	sortByIndex<
		N extends object,
		T extends KeyValue<string, (N & { index?: number }) | undefined>,
	>(a: T, b: T) {
		const ai = a.value?.index || 0;
		const bi = b.value?.index || 0;

		return ai - bi;
	}
}

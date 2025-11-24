import {
	Component,
	Input,
	OnChanges,
	ChangeDetectionStrategy,
} from '@angular/core';
import { KeyValue } from '@angular/common';
import { CommonModule } from '@angular/common';
import { ReteModule } from 'rete-angular-plugin/20';
import { DataNode } from '../../custom-models/nodes/data-node';
import { HandlerType } from '../../types';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { UnsavedChanges } from '../unsaved-changes/unsaved-changes';
@Component({
	templateUrl: './data-node.component.html',
	styleUrls: ['./data-node.component.scss'],
	imports: [ReteModule, CommonModule, NzTooltipModule, UnsavedChanges],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		'data-testid': 'node',
		'[class.selected]': 'data.selected',
		'[class.edited]': 'data.isEdited()',
		'[style.width.px]': 'data.width',
		'[style.height.px]': 'data.height',
	},
})
export class DataNodeComponent implements OnChanges {
	@Input() data!: DataNode & {
		isEdited: () => boolean;
		width: number;
		height: number;
	};
	@Input() emit!: (data: any) => void;
	@Input() rendered!: () => void;

	HandlerType = HandlerType;

	seed = 0;

	constructor() {
		setTimeout(() => this.data.updateEditedState());
	}

	ngOnChanges(): void {
		requestAnimationFrame(() => this.rendered());
		this.seed++; // force render sockets
		// console.log('DDDD', this.data.editedProps(), this.data);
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

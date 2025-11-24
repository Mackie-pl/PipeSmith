import { Component, computed, input, signal, viewChild } from '@angular/core';
import { NzTooltipDirective, NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { NodeEditedProps, NodeEditedPropsKeys } from '../../types';

@Component({
	selector: 'app-unsaved-changes',
	imports: [NzTooltipModule],
	templateUrl: './unsaved-changes.html',
	styleUrl: './unsaved-changes.scss',
	host: {
		'(mousedown)': 'mouseDown.set(true)',
		'(window:mouseup)': 'mouseDown.set(false)',
	},
})
export class UnsavedChanges {
	editedProps = input<string[]>();
	tt = viewChild(NzTooltipDirective);

	mouseDown = signal(false);

	tooltipText = computed(() => {
		const editedProps = this.editedProps();
		if (this.mouseDown()) return '';
		if (!editedProps?.length) return '';
		if (editedProps.includes(NodeEditedPropsKeys.NO_DB_DATA))
			return NodeEditedProps[NodeEditedPropsKeys.NO_DB_DATA];
		return `Changed: ${editedProps.join(', ')}`;
	});
}

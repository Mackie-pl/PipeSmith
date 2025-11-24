import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NzTagComponent } from 'ng-zorro-antd/tag';

@Component({
	selector: 'app-status-tag',
	imports: [NzTagComponent],
	templateUrl: './status-tag.component.html',
	styleUrl: './status-tag.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusTagComponent {
	experiment = input<{ runs: { status: string }[] } | null>();
	run = input<{ status: string } | null>();

	// Available colors: pink, red, yellow, orange, cyan, green, blue, purple, geekblue, magenta, volcano, gold, lime
	private readonly statusToColor = new Map<string, string>([
		['PENDING', 'grey'],
		['RUNNING', 'lime'],
		['COMPLETED', 'green'],
		['FAILED', 'red'],
		['CANCELED', 'gold'],
		['NOT_STARTED', 'blue'],
	]);

	getStatus(): string {
		const status = this.run()?.status || this.experiment()?.runs[0]?.status;
		return status || 'PENDING';
	}

	getStatusColor(): string {
		const status = this.getStatus();
		return this.statusToColor.get(status || 'PENDING') || 'PENDING';
	}
}

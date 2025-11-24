import {
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	inject,
	resource,
	signal,
	viewChild,
} from '@angular/core';
import { ExperimentsConnector } from './experiments.connector';
import { NzListModule } from 'ng-zorro-antd/list';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NzSpaceModule } from 'ng-zorro-antd/space';
import { NzFlexModule } from 'ng-zorro-antd/flex';
import { StatusTagComponent } from '@admin/shared/components/status-tag/status-tag.component';
import { DateAgoPipe } from '../../shared/pipes/date-ago.pipe';
// import { $Enums } from '@prisma/index';

@Component({
	selector: 'app-experiments',
	imports: [
		NzListModule,
		NzButtonModule,
		FormsModule,
		RouterLink,
		NzSpaceModule,
		NzFlexModule,
		StatusTagComponent,
		DateAgoPipe,
	],
	templateUrl: './experiments.component.html',
	styleUrl: './experiments.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExperimentsComponent {
	private readonly connector = inject(ExperimentsConnector);
	isModalVisible = signal(false);
	newExperimentName = '';
	textarea = viewChild('textarea', {
		read: ElementRef,
	});

	experiments = resource({
		loader: () => this.connector.getExperimentsWithLastRun(),
	});

	addNewExperiment() {
		this.isModalVisible.set(true);
	}

	handleCancel() {
		this.isModalVisible.set(false);
	}

	// async handleOk() {
	// 	await this.connector.addNewExperiment(this.newExperimentName);
	// 	this.isModalVisible.set(false);
	// 	this.experiments.reload();
	// }

	// deleteItem(id: number) {
	// 	this.connector.deleteExperiment(id);
	// 	this.experiments.reload();
	// }
}

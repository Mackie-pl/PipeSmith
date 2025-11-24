import {
	ChangeDetectionStrategy,
	Component,
	resource,
	signal,
	viewChild,
	inject,
} from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { FormsModule } from '@angular/forms';
import { NzListModule } from 'ng-zorro-antd/list';
import { RouterLink } from '@angular/router';
import { NzSpaceModule } from 'ng-zorro-antd/space';
import { NzFlexModule } from 'ng-zorro-antd/flex';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { PipelinesService } from './pipelines.service';
import { ElementRef } from '@angular/core';

@Component({
	selector: 'app-pipelines',
	imports: [
		NzButtonModule,
		NzModalModule,
		NzInputModule,
		FormsModule,
		NzListModule,
		RouterLink,
		NzSpaceModule,
		NzFlexModule,
		NzTagModule,
		NzPopconfirmModule,
	],
	templateUrl: './pipelines.component.html',
	styleUrl: './pipelines.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PipelinesComponent {
	// pipelines = signal<Pipeline[]>([]);
	loading = signal(false);
	isModalVisible = signal(false);
	newPipelineName = '';
	nameInput = viewChild('nameInput', {
		read: ElementRef,
	});

	pipelines = resource({
		loader: () => {
			return this.service.getPipelines();
		},
	});

	private readonly service = inject(PipelinesService);

	async ngOnInit() {
		this.loading.set(true);
		// const pipelines = await this.service.getPipelines();
		// this.pipelines.set(pipelines.items);
		this.pipelines.reload();
		this.loading.set(false);
	}

	addNewPipeline() {
		this.isModalVisible.set(true);
	}

	handleCancel() {
		this.isModalVisible.set(false);
	}

	async handleOk() {
		await this.service.addNewPipeline(this.newPipelineName);
		this.isModalVisible.set(false);
		this.pipelines.reload();
	}

	async deleteItem(id: number) {
		await this.service.deletePipeline(id);
		this.pipelines.reload();
	}
}

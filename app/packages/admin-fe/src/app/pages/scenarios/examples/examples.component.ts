import {
	ChangeDetectionStrategy,
	ChangeDetectorRef,
	Component,
	ElementRef,
	signal,
	ViewChild,
} from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzInputModule } from 'ng-zorro-antd/input';
import { FormsModule } from '@angular/forms';
import { Example, Asset } from '@prisma/client';
import { NzListModule } from 'ng-zorro-antd/list';
import { RouterLink } from '@angular/router';
import { NzSpaceModule } from 'ng-zorro-antd/space';
import { NzFlexModule } from 'ng-zorro-antd/flex';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { ScenariosService } from '../scenarios.service';
import { ExamplesConnector } from '../scenario/tabs/examples/examples.connector';
@Component({
	selector: 'app-test',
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
	templateUrl: './examples.component.html',
	styleUrl: './examples.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestComponent {
	isModalVisible = false;
	newTestText = '';
	newTestURLs: string[] = [];
	testItems = signal<(Example & { files?: Asset[] })[]>([]);
	loading = true;
	@ViewChild('textarea') set textarea(
		value: ElementRef<HTMLTextAreaElement>,
	) {
		console.log(value);
		setTimeout(() => {
			value?.nativeElement.focus();
		}, 0);
	}
	constructor(
		private service: ExamplesConnector,
		private cdr: ChangeDetectorRef,
	) {}

	addNewTest() {
		this.isModalVisible = true;
	}

	handleCancel() {
		this.isModalVisible = false;
	}

	async ngOnInit() {
		// this.loading = true;
		// this.testItems.set(await this.service.getExampleItems());
		// this.loading = false;
	}

	async handleOk() {
		console.log(this.newTestText, this.newTestURLs);
		const newItemResponse = await this.service.addNewExampleItem(
			1,
			this.newTestText,
			this.newTestURLs,
		);

		this.isModalVisible = false;
		this.cdr.detectChanges();
		const newItem = newItemResponse.data?.item;
		if (!newItem) {
			throw new Error('Failed to add new test');
		}
		this.testItems.set([...this.testItems(), newItem]);
		console.log('Test added');
	}

	deleteItem(id: number) {
		this.service.deleteExampleItem(id);
		this.testItems.set(this.testItems().filter((item) => item.id !== id));
		this.cdr.detectChanges();
	}
}

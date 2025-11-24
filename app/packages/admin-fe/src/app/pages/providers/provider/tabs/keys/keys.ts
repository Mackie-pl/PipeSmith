import { Provider } from '@admin/pages/providers/providers.service';
import {
	Component,
	input,
	output,
	computed,
	inject,
	signal,
	viewChild,
	TemplateRef,
} from '@angular/core';
import { NzFlexModule } from 'ng-zorro-antd/flex';
import { NzListModule } from 'ng-zorro-antd/list';
import { FormsModule } from '@angular/forms';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzModalService } from 'ng-zorro-antd/modal';
import { KeysConnector } from '@admin/pages/providers/keys.connector';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { DateAgoPipe } from '@admin/shared/pipes/date-ago.pipe';
import { NzTypographyModule } from 'ng-zorro-antd/typography';

@Component({
	selector: 'app-keys',
	imports: [
		NzFlexModule,
		NzListModule,
		FormsModule,
		NzTagModule,
		NzButtonModule,
		NzInputModule,
		NzPopconfirmModule,
		NzTypographyModule,
		DateAgoPipe,
	],
	templateUrl: './keys.html',
	styleUrl: './keys.scss',
})
export class Keys {
	provider = input<Provider | null>(null);
	providerLoading = input<boolean>(false);

	reload = output<void>();

	newKeyTemplate =
		viewChild<TemplateRef<{ params: { name: string } }>>('newKeyTemplate');

	private readonly connector = inject(KeysConnector);
	private readonly modal = inject(NzModalService);

	newKeyName = signal('');
	newKey = signal('');
	operationsLoading = signal(false);
	loading = computed(
		() => this.operationsLoading() || this.providerLoading(),
	);

	async addNewKey() {
		const provider = this.provider();
		if (!provider) return;
		this.newKeyName.set('');
		this.newKey.set('');

		this.modal.create({
			nzTitle: 'Add new key',
			nzContent: this.newKeyTemplate(),
			nzMaskClosable: false,
			nzClosable: true,
			nzOnOk: () => this.addNewKeyConfirm(),
		});
	}

	async addNewKeyConfirm() {
		const provider = this.provider();
		if (!provider) return;
		this.operationsLoading.set(true);
		await this.connector.addKey(
			provider.id,
			this.newKeyName(),
			this.newKey(),
		);
		this.reload.emit();
		this.operationsLoading.set(false);
	}

	async removeKey(id: number) {
		const provider = this.provider();
		if (!provider) return;
		this.operationsLoading.set(true);
		await this.connector.deleteKey(id);
		this.reload.emit();
		this.operationsLoading.set(false);
	}
}

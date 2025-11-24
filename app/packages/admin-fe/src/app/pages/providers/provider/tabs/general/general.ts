import { Provider } from '@admin/pages/providers/providers.service';
import {
	Component,
	input,
	linkedSignal,
	output,
	viewChild,
} from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzButtonModule } from 'ng-zorro-antd/button';

@Component({
	selector: 'app-general',
	imports: [
		NzFormModule,
		FormsModule,
		NzInputModule,
		NzSwitchModule,
		NzInputNumberModule,
		NzButtonModule,
	],
	templateUrl: './general.html',
	styleUrl: './general.scss',
})
export class General {
	provider = input<Provider | null>(null);
	send = output<Omit<Provider, 'models'>>();

	myForm = viewChild<NgForm>('myForm');

	autoPing = linkedSignal(() => (this.provider()?.pingInterval || 0) > 0);

	submitForm() {
		if (!this.myForm()?.valid) {
			return;
		}
		const provider = this.provider();
		if (!provider) return;

		// Create a copy without knownModels
		const { models: _, ...updateData } = { ...provider };

		// If you need to update knownModels relationships, do it like this:
		// updateData.knownModels = {
		//   connect: [{ id: someModelId }],
		//   disconnect: [{ id: someOtherModelId }]
		// };

		if (!this.autoPing()) {
			updateData.pingInterval = null;
		}

		this.send.emit(updateData);
	}
}

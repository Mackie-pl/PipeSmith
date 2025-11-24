import { Component, input, output } from '@angular/core';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { NzBreadCrumbModule } from 'ng-zorro-antd/breadcrumb';
import { NzPageHeaderModule } from 'ng-zorro-antd/page-header';
import { Provider } from '../../providers.service';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzSpaceModule } from 'ng-zorro-antd/space';
import { NzButtonModule } from 'ng-zorro-antd/button';

@Component({
	selector: 'app-header',
	imports: [
		NzPageHeaderModule,
		NzBadgeModule,
		NzBreadCrumbModule,
		NzTagModule,
		NzSpaceModule,
		NzButtonModule,
	],
	templateUrl: './header.html',
	styleUrl: './header.scss',
})
export class Header {
	provider = input<Provider | null>(null);
	isRunning = input<boolean | undefined>(undefined);

	checkIfProviderIsRunning = output<void>();
}

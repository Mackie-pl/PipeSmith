import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NzBreadCrumbModule } from 'ng-zorro-antd/breadcrumb';
import { NzPageHeaderModule } from 'ng-zorro-antd/page-header';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzSpaceModule } from 'ng-zorro-antd/space';
import { Scenario } from '../../scenarios.service';

@Component({
	selector: 'app-header',
	imports: [
		NzPageHeaderModule,
		NzBreadCrumbModule,
		NzSpaceModule,
		NzButtonModule,
		NzIconModule,
		RouterLink,
	],
	templateUrl: './header.component.html',
	styleUrl: './header.component.scss',
})
export class HeaderComponent {
	scenario = input<Scenario | undefined>();
}

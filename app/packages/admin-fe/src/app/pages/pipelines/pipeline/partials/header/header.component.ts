import { Component, input } from '@angular/core';
import { NzPageHeaderModule } from 'ng-zorro-antd/page-header';
import { NzBreadCrumbModule } from 'ng-zorro-antd/breadcrumb';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzFlexModule } from 'ng-zorro-antd/flex';
import { NzSpaceModule } from 'ng-zorro-antd/space';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { RouterModule } from '@angular/router';
import { Pipeline } from '@admin/pages/pipelines/pipelines.service';
import { DateAgoPipe } from '@admin/shared/pipes/date-ago.pipe';

@Component({
	selector: 'app-header',
	imports: [
		NzPageHeaderModule,
		NzBreadCrumbModule,
		NzButtonModule,
		NzFlexModule,
		NzSpaceModule,
		NzIconModule,
		NzTagModule,
		RouterModule,
		DateAgoPipe,
	],
	templateUrl: './header.component.html',
	styleUrl: './header.component.scss',
})
export class HeaderComponent {
	pipeline = input<Pipeline>();
}

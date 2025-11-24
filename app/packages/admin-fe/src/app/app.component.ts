import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { NzResultModule } from 'ng-zorro-antd/result';
import { inject } from '@angular/core';
import { InfoService } from './shared/info.service';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzSpinModule } from 'ng-zorro-antd/spin';

@Component({
	selector: 'app-root',
	imports: [
		RouterLink,
		RouterOutlet,
		NzIconModule,
		NzLayoutModule,
		NzMenuModule,
		NzResultModule,
		NzButtonModule,
		NzSpinModule,
	],
	templateUrl: './app.component.html',
	styleUrl: './app.component.scss',
})
export class AppComponent {
	infoService = inject(InfoService);
	isCollapsed = false;

	ngOnInit() {
		this.infoService.reloadInfo();
	}

	reloadPage() {
		window.location.reload();
	}
}

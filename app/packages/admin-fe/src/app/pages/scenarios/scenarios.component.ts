import {
	ChangeDetectionStrategy,
	ChangeDetectorRef,
	Component,
	signal,
} from '@angular/core';

import { ScenariosService } from './scenarios.service';
import { Scenario } from '@prisma/index';
import { FormsModule } from '@angular/forms';
import { AntDesignComponents } from '../../shared/ant-design.imports';
import { RouterLink } from '@angular/router';

@Component({
	selector: 'app-test',
	imports: [...AntDesignComponents, FormsModule, RouterLink],
	templateUrl: './scenarios.component.html',
	styleUrl: './scenarios.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScenariosComponent {
	loading = true;
	scenarios = signal<Scenario[]>([]);
	isNewScenarioVisible = signal(false);
	newScenarioName = signal('');

	constructor(
		private service: ScenariosService,
		private cdr: ChangeDetectorRef
	) {}

	async ngOnInit() {
		this.loading = true;
		this.scenarios.set(await this.service.getScenarios());
		this.loading = false;
		this.cdr.detectChanges();
	}

	async addNewScenario() {
		const newScenario = await this.service.addNewScenario(
			this.newScenarioName()
		);
		if (!newScenario.data) {
			throw new Error('Failed to add new scenario');
		}
		this.scenarios.set([...this.scenarios(), newScenario.data]);
		this.newScenarioName.set('');
		this.isNewScenarioVisible.set(false);
	}
}

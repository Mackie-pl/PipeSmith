import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	input,
	resource,
	viewChild,
} from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { NgForm } from '@angular/forms';
import { AntDesignComponents } from '../../../shared/ant-design.imports';
import { ScenariosService } from '../scenarios.service';
import { ExamplesComponent } from './tabs/examples/examples.component';
import { ConfigComponent } from './tabs/config/config.component';
import { HeaderComponent } from './header/header.component';
import { EmptyComponent } from '../../../shared/components/placeholders/empty/empty.component';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { EvaluationComponent } from './tabs/evaluation/evaluation.component';
@Component({
	selector: 'app-scenario',
	templateUrl: './scenario.component.html',
	styleUrl: './scenario.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		...AntDesignComponents,
		ExamplesComponent,
		ConfigComponent,
		EvaluationComponent,
		HeaderComponent,
		EmptyComponent,
		NzSpinModule,
		RouterModule,
	],
})
export class ScenarioComponent {
	id = input<string | undefined>(undefined);
	tab = input<string | undefined>(undefined);
	runId = input<string | undefined>(undefined);

	// scenario = signal<Scenario | null>(null);
	myForm = viewChild<NgForm>('myForm');

	private service = inject(ScenariosService);
	private router = inject(Router);

	scenarioResource = resource({
		params: this.id,
		loader: async ({ params }) => {
			const res = await this.service.getScenarioWithExamples(params, [
				404,
			]);
			console.log(res);
			return res;
		},
	});

	loading = computed(() => this.scenarioResource.isLoading());
	error = computed(() => this.scenarioResource.error());
	notFound = computed(() => {
		const error = this.scenarioResource.error();
		if (error?.cause === 404) {
			return true;
		}
		return false;
	});

	updateScenario() {
		const scenario = this.scenarioResource.value();
		if (!scenario) return;

		const { examples, ...updateData } = { ...scenario };

		// If you need to update knownModels relationships, do it like this:
		// updateData.knownModels = {
		//   connect: [{ id: someModelId }],
		//   disconnect: [{ id: someOtherModelId }]
		// };

		this.service.updateScenario(scenario.id.toString(), updateData);
	}

	submitForm() {
		if (!this.myForm()?.valid) {
			return;
		}
		this.updateScenario();
	}

	constructor() {
		effect(() => {
			const tab = this.tab();
			// change url param tab=overview if it's empty
			if (!tab) {
				this.router.navigate([], {
					queryParams: { tab: 'overview' },
					queryParamsHandling: 'merge',
					replaceUrl: true,
				});
			}
		});
	}
}

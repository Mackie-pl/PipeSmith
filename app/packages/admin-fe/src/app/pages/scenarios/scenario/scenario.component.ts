import {
	ChangeDetectionStrategy,
	ChangeDetectorRef,
	Component,
	computed,
	input,
	resource,
	signal,
	ViewChild,
} from '@angular/core';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { FormsModule, NgForm } from '@angular/forms';
import { AntDesignComponents } from '../../../shared/ant-design.imports';
import { Scenario, ScenariosService } from '../scenarios.service';
import { ExamplesComponent } from './tabs/examples/examples.component';
import { ConfigComponent } from './tabs/config/config.component';
import { HeaderComponent } from './header/header.component';
import { EmptyComponent } from '../../../shared/components/placeholders/empty/empty.component';
import { NzSpinModule } from 'ng-zorro-antd/spin';
@Component({
	selector: 'app-scenario',
	templateUrl: './scenario.component.html',
	styleUrl: './scenario.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		...AntDesignComponents,
		ExamplesComponent,
		ConfigComponent,
		HeaderComponent,
		EmptyComponent,
		NzSpinModule,
		RouterModule,
	],
})
export class ScenarioComponent {
	id = input<string | undefined>(undefined);

	// scenario = signal<Scenario | null>(null);
	@ViewChild('myForm') myForm!: NgForm;
	constructor(private service: ScenariosService) {}

	scenarioResource = resource({
		params: this.id,
		loader: async ({ params }) => {
			const res = await this.service.getScenario(params, [404]);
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
		if (!this.myForm.valid) {
			return;
		}
		this.updateScenario();
	}
}

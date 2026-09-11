/**
 * One scenario's comparison page — a frame around `app-compare`.
 *
 * The chart component stays presentational and takes a scenario id, so the same
 * view can be embedded elsewhere later without dragging routing into it.
 */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	resource,
} from '@angular/core';
import { RouterModule } from '@angular/router';

import { CompareComponent } from '../compare/compare.component';
import { ScenariosService } from '@admin/pages/scenarios/scenarios.service';
import { AntDesignComponents } from '@admin/shared/ant-design.imports';

@Component({
	selector: 'app-comparison',
	templateUrl: './comparison.component.html',
	styleUrl: './comparison.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [...AntDesignComponents, RouterModule, CompareComponent],
})
export class ComparisonComponent {
	/** Route param, so it arrives as a string. */
	scenarioId = input.required<string>();

	private scenarios = inject(ScenariosService);

	numericId = computed(() => Number(this.scenarioId()));

	scenarioResource = resource({
		params: () => this.scenarioId(),
		loader: ({ params }) => this.scenarios.getScenario(params, [404]),
	});

	name = computed(
		() => this.scenarioResource.value()?.name ?? `Scenario #${this.scenarioId()}`,
	);
}

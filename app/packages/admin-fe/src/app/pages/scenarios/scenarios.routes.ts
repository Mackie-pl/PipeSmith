import { Routes } from '@angular/router';
import { ScenariosComponent } from './scenarios.component';
import { ScenarioComponent } from './scenario/scenario.component';
import { ExampleComponent } from './scenario/tabs/examples/example/example.component';

export const SCENARIOS_ROUTES: Routes = [
	{ path: '', component: ScenariosComponent },
	{ path: ':id', component: ScenarioComponent },
	{ path: ':scenarioId/examples/:exampleId', component: ExampleComponent },
];

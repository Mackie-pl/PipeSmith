import { Routes } from '@angular/router';

export const routes: Routes = [
	{ path: '', pathMatch: 'full', redirectTo: '/dashboard' },
	{
		path: 'dashboard',
		loadChildren: () =>
			import('./pages/dashboard/dashboard.routes').then(
				(m) => m.DASHBOARD_ROUTES,
			),
	},
	{
		path: 'scenarios',
		loadChildren: () =>
			import('./pages/scenarios/scenarios.routes').then(
				(m) => m.SCENARIOS_ROUTES,
			),
	},
	{
		path: 'pipelines',
		loadChildren: () =>
			import('./pages/pipelines/pipelines.routes').then(
				(m) => m.PIPELINES_ROUTES,
			),
	},
	{
		path: 'comparisons',
		loadChildren: () =>
			import('./pages/comparisons/comparisons.routes').then(
				(m) => m.COMPARISONS_ROUTES,
			),
	},
	{
		path: 'experiments',
		loadChildren: () =>
			import('./pages/experiments/experiments.routes').then(
				(m) => m.EXPERIMENTS_ROUTES,
			),
	},
	// {
	// 	path: 'runs',
	// 	loadChildren: () =>
	// 		import('./pages/runs/runs.routes').then((m) => m.RUNS_ROUTES),
	// },
	{
		path: 'providers',
		loadChildren: () =>
			import('./pages/providers/providers.routes').then(
				(m) => m.PROVIDERS_ROUTES,
			),
	},
];

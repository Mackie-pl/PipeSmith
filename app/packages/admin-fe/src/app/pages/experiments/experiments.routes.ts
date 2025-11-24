import { Routes } from '@angular/router';
import { ExperimentsComponent } from './experiments.component';
import { NewExperimentComponent } from './new-experiment/new-experiment.component';
import { ExperimentComponent } from './experiment/experiment.component';

export const EXPERIMENTS_ROUTES: Routes = [
	{ path: '', component: ExperimentsComponent },
	{ path: 'new', component: NewExperimentComponent },
	{ path: ':id', component: ExperimentComponent },
];

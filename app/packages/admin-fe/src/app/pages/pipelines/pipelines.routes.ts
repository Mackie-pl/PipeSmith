import { Routes } from '@angular/router';
import { PipelinesComponent } from './pipelines.component';
import { PipelineComponent } from './pipeline/pipeline.component';
import { BuilderComponent } from './pipeline/builder/builder.component';
import { unsavedChangesGuard } from '@admin/shared/guards/unsaved-changes-guard';

export const PIPELINES_ROUTES: Routes = [
	{ path: '', component: PipelinesComponent },
	{ path: ':id', component: PipelineComponent },
	{
		path: ':id/builder',
		component: BuilderComponent,
		canDeactivate: [unsavedChangesGuard],
	},
];

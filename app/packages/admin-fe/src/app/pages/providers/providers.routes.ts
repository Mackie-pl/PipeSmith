import { Routes } from '@angular/router';
import { ProvidersComponent } from './providers.component';
import { ProviderComponent } from './provider/provider.component';

export const PROVIDERS_ROUTES: Routes = [
	{ path: '', component: ProvidersComponent },
	{ path: ':id', component: ProviderComponent },
];

import { Routes } from '@angular/router';
import { ComparisonsComponent } from './comparisons.component';
import { ComparisonComponent } from './comparison/comparison.component';

/**
 * Comparisons are their own section, not a tab.
 *
 * A comparison is about a *dataset across models*, which is a different
 * question from "how did this one experiment go" — and it is usually the
 * question you arrive with. Living under a scenario tab made it reachable only
 * by first knowing which scenario you wanted, and unlinkable once you got there.
 */
export const COMPARISONS_ROUTES: Routes = [
	{ path: '', component: ComparisonsComponent },
	{ path: ':scenarioId', component: ComparisonComponent },
];

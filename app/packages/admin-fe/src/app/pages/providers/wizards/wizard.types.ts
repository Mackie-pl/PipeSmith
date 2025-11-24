import { WritableSignal } from '@angular/core';
import type { ProviderPlainInputCreate } from '@prismabox/Provider';

export interface WizardInterface {
	step: WritableSignal<number>;
	STEPS_COUNT: number;
	nextStep?: () => void;
	getResult: () => typeof ProviderPlainInputCreate.static;
}

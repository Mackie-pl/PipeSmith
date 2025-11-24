import { CloneConfirmType } from '@admin/pages/experiments/experiment/types';
import { Signal, Type, WritableSignal } from '@angular/core';
import { Experiment } from '@admin/pages/pipelines/pipelines.service';

export interface PreventLeave {
	dirty(): boolean;
}

export interface CloneModal {
	newName: Signal<string>;
	loading: WritableSignal<null | CloneConfirmType>;
	experimentSelected?: Signal<Experiment | null>;
}

export type CloneModalComponent = Type<CloneModal>;

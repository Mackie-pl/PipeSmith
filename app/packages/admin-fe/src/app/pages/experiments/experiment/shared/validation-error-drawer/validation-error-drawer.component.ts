import { HandlerType } from '@admin/pages/pipelines/pipeline/builder/rete/types';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
} from '@angular/core';
import {
	ValidateError,
	ValidationErrorCode,
} from '@be/modules/experiments/execution/types/error.types';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NZ_DRAWER_DATA } from 'ng-zorro-antd/drawer';
import { RouterLink } from '@angular/router';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { PipelineVersion } from '@admin/pages/pipelines/pipelines.service';

interface suggestion {
	title: string;
	text: string;
	buttons: {
		text: string;
		primary?: boolean;
		href?: string;
		action?: () => void;
	}[];
}

@Component({
	selector: 'app-validation-error-drawer',
	imports: [NzButtonModule, RouterLink, NzIconModule],
	templateUrl: './validation-error-drawer.component.html',
	styleUrl: './validation-error-drawer.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ValidationErrorDrawerComponent {
	nzData: {
		error: ValidateError;
		pipelineVersion: PipelineVersion;
	} = inject(NZ_DRAWER_DATA);

	suggestions = computed(() => {
		const suggestions: suggestion[] = [];
		const llmSteps = this.nzData.pipelineVersion?.steps?.steps.filter(
			(step) => step && step.handlerType === HandlerType['LLM'],
		);
		const gotLLMStep = !!llmSteps?.length;
		console.log('error', this.nzData.error, gotLLMStep);

		if (
			[
				ValidationErrorCode.VALUE_MISMATCH,
				ValidationErrorCode.DIFF_MISMATCH,
			].includes(this.nzData.error.code) &&
			gotLLMStep
		) {
			if (!this.nzData.pipelineVersion) return suggestions;
			suggestions.push({
				title: 'Try improving the prompt',
				text: 'Incorrect answers might be due to a bad prompt. Try to improve it in your pipeline.',
				buttons: [
					{
						text: 'To the builder',
						primary: true,
						href: `/pipelines/${this.nzData.pipelineVersion.pipelineId}/builder`,
					},
				],
			});
		}

		if (
			this.nzData.error.code ===
				ValidationErrorCode.WHITESPACE_MISMATCH &&
			gotLLMStep
		) {
			if (!this.nzData.pipelineVersion) return suggestions;
			suggestions.push({
				title: 'Stop characters',
				text: 'You might be getting extra characters at the end of the answer. Try to add stop characters in your pipeline.',
				buttons: [
					{
						text: 'To the builder',
						primary: true,
						href: `/pipelines/${this.nzData.pipelineVersion.pipelineId}/builder`,
					},
				],
			});
		}

		return suggestions;
	});
}

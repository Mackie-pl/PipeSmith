import { computed, Injectable, signal } from '@angular/core';
import { ERROR_MESSAGES, WARNING_MESSAGES } from './constants';
import { PipelineVersionError, PipelineVersionWarning } from '@prisma/index';

@Injectable()
export class AlertService {
	errors = signal<{ text: string; code: PipelineVersionError }[]>([]);
	warnings = signal<{ text: string; code: PipelineVersionWarning }[]>([]);

	errorCodes = computed(() => this.errors().map((e) => e.code));
	warningCodes = computed(() => this.warnings().map((e) => e.code));

	errorMsg = computed(() =>
		this.errors()
			.map((e) => e.text)
			.join(', '),
	);
	warningMsg = computed(() =>
		this.warnings()
			.map((e) => e.text)
			.join(', '),
	);

	addError(code: PipelineVersionError, context?: Record<string, string>) {
		if (this.errorCodes().includes(code)) return;
		let msg: string = ERROR_MESSAGES[code];
		if (context) {
			msg = msg.replace(/{{(\w+)}}/g, (_, key) => context[key]);
		}
		this.errors.update((e) => [...e, { text: msg, code }]);
	}

	addWarning(code: PipelineVersionWarning, context?: Record<string, string>) {
		if (this.warningCodes().includes(code)) return;
		let msg: string = WARNING_MESSAGES[code];
		if (context) {
			msg = msg.replace(/{{(\w+)}}/g, (_, key) => context[key]);
		}
		this.warnings.update((e) => [...e, { text: msg, code }]);
	}

	clear() {
		this.errors.set([]);
		this.warnings.set([]);
	}
}

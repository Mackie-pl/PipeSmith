import { inject, Injectable } from '@angular/core';
import { NzModalService } from 'ng-zorro-antd/modal';
import { ScenariosService } from '@admin/pages/scenarios/scenarios.service';
import type { OutputSchema } from '@be/types/output-schema';
import { outputSchemaFromTypeBoxSource } from '@admin/shared/utils/typebox-source';
import { ModalData, OutputSchemaAiCreator } from './output-schema-ai-creator';

@Injectable({ providedIn: 'root' })
export class OutputSchemaAiCreatorService {
	private modal = inject(NzModalService);
	private scenariosService = inject(ScenariosService);

	/**
	 * Opens the "derive schema with AI" wizard.
	 * Resolves with the schema the user accepted, or undefined if they cancelled.
	 */
	deriveOutputSchema(
		scenario: { id: number; name: string; description: string | null },
		currentSchema: OutputSchema | null,
	): Promise<OutputSchema | undefined> {
		let resolveFn!: (value: OutputSchema | undefined) => void;
		const promise = new Promise<OutputSchema | undefined>((resolve) => {
			resolveFn = resolve;
		});

		const modal = this.modal.create<OutputSchemaAiCreator, ModalData>({
			nzTitle: 'Derive JSON schema',
			nzContent: OutputSchemaAiCreator,
			nzWidth: 760,
			nzOkText: 'Generate',
			nzOnOk: async (instance) => {
				if (instance.currentStep() !== 0) {
					resolveFn(instance.derivedSchema() ?? undefined);
					return true;
				}

				instance.errorText.set(null);

				// A self-contained TypeBox definition converts locally - no request,
				// no model. One that references helpers or constants defined
				// elsewhere cannot, and falls through to the model instead.
				let escalatedTypeBox = false;
				if (instance.sourceMode() === 'TYPEBOX') {
					const result = outputSchemaFromTypeBoxSource(
						instance.typeboxSource(),
					);
					if (result.ok) {
						instance.derivedSchema.set(result.schema);
						instance.repaired.set(false);
						instance.convertedLocally.set(true);
						instance.currentStep.set(1);
						modal.updateConfig({
							nzOkText: 'Use this schema',
							nzOkDisabled: false,
						});
						return false;
					}
					if (!result.unresolved.length) {
						// A genuine syntax problem - the model will not do better.
						instance.errorText.set(result.error);
						return false;
					}
					if (instance.model() === 'null') {
						instance.errorText.set(
							`${result.error} Pick a model above and press Convert again to let it translate the definition.`,
						);
						return false;
					}
					escalatedTypeBox = true;
				}

				modal.updateConfig({ nzOkLoading: true });
				try {
					const result = await this.scenariosService.deriveOutputSchema({
						scenarioId: scenario.id,
						modelSelection: instance.model(),
						rawSample:
							instance.sourceMode() === 'RAW'
								? instance.rawSample()
								: undefined,
						typeboxSource: escalatedTypeBox
							? instance.typeboxSource()
							: undefined,
						exampleIds:
							instance.sourceMode() === 'EXAMPLES'
								? instance.selectedExampleIds()
								: undefined,
						instructions: instance.instructions() || undefined,
					});
					instance.convertedLocally.set(false);
					instance.derivedSchema.set(result.schema);
					instance.repaired.set(result.repaired);
					instance.currentStep.set(1);
					modal.updateConfig({
						nzOkText: 'Use this schema',
						nzOkDisabled: false,
					});
				} catch (error) {
					instance.errorText.set(this.errorMessage(error));
				} finally {
					modal.updateConfig({ nzOkLoading: false });
				}
				// Stay open: either we advanced to the review step, or we showed an error.
				return false;
			},
			// Without this the promise would never settle on Cancel / Esc.
			nzOnCancel: () => resolveFn(undefined),
			nzData: {
				scenarioId: scenario.id,
				scenarioName: scenario.name,
				scenarioDescription: scenario.description,
				currentSchema,
			},
		});

		return promise;
	}

	private errorMessage(error: unknown) {
		return error instanceof Error
			? error.message
			: typeof error === 'object' && error && 'message' in error
				? String(error.message)
				: 'Schema generation failed';
	}
}

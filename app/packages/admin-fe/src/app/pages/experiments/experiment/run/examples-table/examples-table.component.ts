import {
	ExperimentsConnector,
	type SingleExperiment,
} from '@admin/pages/experiments/experiments.connector';
import { ExamplesConnector } from '@admin/pages/scenarios/scenario/tabs/examples/examples.connector';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	resource,
	inject,
	OnDestroy,
} from '@angular/core';
import type { $Enums, PipelineVersion } from '@prisma/index';
import type { JsonValue } from '@prisma/runtime/library';
import { NzTableModule } from 'ng-zorro-antd/table';
import { ExampleContentStringifyPipe } from '@admin/shared/pipes/example-content-stringify.pipe';
import type {
	ValidateError,
	GeneralError,
} from '@be/modules/experiments/execution/types/error.types';
import { ProblemTagComponent } from '@admin/shared/components/problem-tag/problem-tag.component';
import { ExperimentResultStringifyPipe } from '@admin/shared/pipes/experiment-result-stringify.pipe';
import { DiffPipe } from '@admin/shared/pipes/diff.pipe';
import {
	NzDrawerModule,
	NzDrawerRef,
	NzDrawerService,
} from 'ng-zorro-antd/drawer';
import { ValidationErrorDrawerComponent } from '../../shared/validation-error-drawer/validation-error-drawer.component';
import { HandlerType } from '@admin/pages/pipelines/pipeline/builder/rete/types';

interface ExampleTableData {
	exampleId: number;
	problems?: ValidateError[];
	content?: JsonValue;
	output?: JsonValue;
	expected?: JsonValue;
	expectedType?: $Enums.InputOutputType | undefined;
	status: $Enums.RunStatus;
	generalErrors?: GeneralError[];
	generalErrorStr?: string;
}

@Component({
	selector: 'app-examples-table',
	imports: [
		NzTableModule,
		ExampleContentStringifyPipe,
		ProblemTagComponent,
		ExperimentResultStringifyPipe,
		DiffPipe,
		NzDrawerModule,
	],
	templateUrl: './examples-table.component.html',
	styleUrl: './examples-table.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExamplesTableComponent implements OnDestroy {
	ngOnDestroy(): void {
		if (this.openedDrawer) this.openedDrawer.close();
	}
	runId = input<number | null | undefined>();
	experiment = input<SingleExperiment | null>();

	drawerService = inject(NzDrawerService);
	examplesConnector = inject(ExamplesConnector);
	experimentsConnector = inject(ExperimentsConnector);

	openedDrawer: NzDrawerRef<ValidationErrorDrawerComponent, string> | null =
		null;

	// for now, load all examples data. later, we will load only the examples that are needed
	examplesRes = resource({
		params: () => ({
			scenarioId: this.experiment()?.scenarioId,
			page: 1,
			pageSize: 10,
		}),
		loader: async ({ params }) => {
			if (!params.scenarioId) return [];
			const examples = await this.examplesConnector.getExampleItems(
				params.scenarioId,
				params.page,
				params.pageSize,
			);
			return examples;
		},
	});

	stepsRes = resource({
		params: () => {
			if (!this.runId()) return undefined;
			if (!this.examplesRes.value()?.length) return undefined;
			return {
				runId: this.runId(),
				selectedExamplesArr: this.examplesRes.value()?.map((x) => x.id),
			};
		},
		loader: async ({ params }) => {
			if (!params.runId) return [];
			const steps = await this.experimentsConnector.getRunDetails(
				params.runId,
				params.selectedExamplesArr,
			);
			return steps.item.runStep;
		},
	});

	// ioStepIds = computed(() => {
	// 	console.log('ioStepIds', this.experiment());
	// 	const steps = this.experiment()?.pipelineVersion.steps;
	// 	if (!steps?.steps || !Array.isArray(steps.steps)) return null;
	// 	return {
	// 		input: steps.steps.find(
	// 			(step) => step['handlerType'] === HandlerType.ENTRY,
	// 		)?.id,
	// 		output: steps.steps.find(
	// 			(step) => step['handlerType'] === HandlerType.EXIT,
	// 		)?.id,
	// 	};
	// });

	examplesTableData = computed(() => {
		const steps = this.stepsRes.value();
		if (!steps) return [];
		//now get data from input & output grouped by example
		return steps
			.reduce((acc: ExampleTableData[], step) => {
				let exampleRow: (typeof acc)[0] | undefined = acc.find(
					(x) => x.exampleId === step.exampleId,
				);
				if (!exampleRow) {
					const example = this.examplesRes
						.value()
						?.find((x) => x.id === step.exampleId);
					exampleRow = {
						exampleId: step.exampleId,
						content: example?.inputData,
						problems: [],
						expected: example?.expectedOutput,
						expectedType: example?.expectedOutputType,
						generalErrors: [],
						generalErrorStr: '',
						status: step.status,
					};
					if (!exampleRow) throw new Error('Example row not found');
					acc.push(exampleRow);
				}
				if (step.status === 'FAILED') {
					exampleRow.generalErrors?.push(...step.generalErrors);
					exampleRow.status = 'FAILED';
				}
				if (step.step.handlerType === HandlerType.EXIT) {
					exampleRow.problems = step.outputErrors;
					exampleRow.output = step.output;
				}
				return acc;
			}, [] as ExampleTableData[])
			.map((exampleRow) => {
				if (exampleRow.generalErrors?.length) {
					// TODO maybe make error handling here more robust
					const earliestError = exampleRow.generalErrors.sort(
						(a, b) =>
							new Date(a.timestamp).getTime() -
							new Date(b.timestamp).getTime(),
					)[0];
					exampleRow.generalErrorStr = earliestError.message;
				}
				return exampleRow;
			});
	});

	openValidationError(error: ValidateError) {
		const pipelineVersion = this.experiment()?.pipelineVersion;
		if (!pipelineVersion) return;
		this.openedDrawer = this.drawerService.create<
			ValidationErrorDrawerComponent,
			{ error: ValidateError; pipelineVersion: PipelineVersion },
			string
		>({
			nzTitle: error.message,
			// nzFooter: 'Footer',
			// nzExtra: 'Extra',
			nzPlacement: 'bottom',
			nzContent: ValidationErrorDrawerComponent,
			nzData: {
				error,
				pipelineVersion,
			},
		});

		// drawerRef.afterOpen.subscribe(() => {
		// 	console.log('Drawer(Component) open');
		// });

		this.openedDrawer.afterClose.subscribe((data) => {
			console.log(data);
			this.openedDrawer = null;
		});
	}
}

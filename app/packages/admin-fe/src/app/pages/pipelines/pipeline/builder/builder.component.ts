import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	ElementRef,
	inject,
	Injector,
	input,
	resource,
	signal,
	viewChild,
} from '@angular/core';
import { InspectorComponent } from './inspector/inspector.component';
import { ReteService } from './rete/rete-editor';
import { PipelinesService } from '../../pipelines.service';
import { Router } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { ModelsConnector } from '@admin/shared/services/models.connector';
import { NzSelectComponent, NzSelectModule } from 'ng-zorro-antd/select';
import { FormsModule } from '@angular/forms';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { RouterLink } from '@angular/router';
import { ErrorComponent } from '@admin/shared/components/placeholders/error/error.component';
import { PreventLeave } from '@admin/types/component-interfaces';
import { CloneExperimentService } from '@admin/shared/services/clone-experiment.service';
import { AlertService } from './alert.service';

@Component({
	selector: 'app-builder',
	imports: [
		InspectorComponent,
		NzButtonModule,
		NzAlertModule,
		NzBadgeModule,
		NzIconModule,
		NzSelectComponent,
		NzSelectModule,
		FormsModule,
		NzTooltipModule,
		NzEmptyModule,
		RouterLink,
		ErrorComponent,
	],
	templateUrl: './builder.component.html',
	styleUrl: './builder.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	providers: [AlertService, ReteService],
	host: {
		'(window:beforeunload)': 'canDeactivate($event)',
	},
})
export class BuilderComponent implements PreventLeave {
	readonly pipelineId = input<number>(0, { alias: 'id' });

	private readonly injector = inject(Injector);
	public readonly reteService = inject(ReteService);
	public readonly alertService = inject(AlertService);
	public readonly pipelineService = inject(PipelinesService);
	private readonly modelsConnector = inject(ModelsConnector);
	private readonly messageService = inject(NzMessageService);
	private readonly cloneExperimentService = inject(CloneExperimentService);
	private readonly router = inject(Router);

	dirty = computed(() => this.reteService.areNodesEdited());

	steps = resource({
		params: () => this.pipelineId(),
		loader: ({ params }) => {
			const id = params;
			if (!id) return Promise.resolve(null);
			return this.pipelineService.getSteps(id);
		},
	});

	pipelineResource = resource({
		params: () => this.pipelineId(),
		loader: ({ params }) => {
			const id = params;
			if (!id) return Promise.resolve(null);
			return this.pipelineService.getPipeline(id);
		},
	});

	modelVariantsResource = resource({
		loader: () => this.modelsConnector.getAllModelsAndVariants(),
	});

	container = viewChild('rete', {
		read: ElementRef,
	});

	versionType = signal<'major' | 'minor' | 'patch'>('patch');

	nextVersion = computed(() => {
		const pipeline = this.pipelineResource.value();
		if (!pipeline) return null;
		const version = pipeline.item?.versions.at(0)?.version;
		if (!version) return '???';
		const [major, minor, patch] = version
			.replace('v', '')
			.split('.')
			.map((v) => +v);
		if (this.versionType() === 'major') return `v${major + 1}.0.0`;
		if (this.versionType() === 'minor') return `v${major}.${minor + 1}.0`;
		return `v${major}.${minor}.${patch + 1}`;
	});

	constructor() {
		effect(() => {
			const steps = this.steps.value();
			const modelVariants = this.modelVariantsResource.value();
			if (!steps || !modelVariants) return;
			this.reteService.addNodesFromBE(steps.data, modelVariants);
		});
	}

	canDeactivate(e: BeforeUnloadEvent): boolean | string {
		if (this.dirty()) {
			e.preventDefault();
			return 'Are you sure you want to leave?';
		}
		return true;
	}

	ngOnInit(): void {
		this.steps.reload();
		this.pipelineResource.reload();
	}

	async ngAfterViewInit(): Promise<void> {
		const el = this.container()?.nativeElement;
		if (!el) return;
		const id = this.pipelineId();
		if (!id) return;

		await this.reteService.createEditor(el, this.injector, id);
		this.reteService.updateStatus();
	}

	addNode() {
		this.reteService.addNode();
	}

	async savePipeline() {
		const id = this.pipelineId();
		if (!id) return;
		try {
			const steps = this.reteService.getStepsData();
			const response = await this.pipelineService.updateSteps(
				id,
				steps,
				this.versionType(),
				this.alertService.errorCodes(),
			);
			this.messageService.success(
				`Pipeline saved successfully (version ${response.version.version})`,
			);
			this.reteService.updateWithBEData(response.steps);
			this.pipelineResource.reload();
		} catch (e: unknown) {
			const message =
				e instanceof Error ? e.message : 'Failed to save pipeline';
			this.messageService.error(message);
		}
	}

	update() {
		// debugger;
		this.reteService.updateStatus();
	}

	createNewExperiment() {
		this.router.navigate(['experiments', 'new'], {
			queryParams: {
				pipelineVersionId: this.pipelineResource
					.value()
					?.item?.versions.at(0)?.id,
			},
		});
	}

	async runPipeline() {
		const pipeline = this.pipelineResource.value()?.item;
		if (!pipeline) throw new Error('Pipeline not found or not loaded');
		const result = await this.cloneExperimentService.usePipeline(pipeline);
		if (!result) return;
		if (result.createNew) {
			this.createNewExperiment();
		}
	}
}

import {
	Component,
	ChangeDetectionStrategy,
	input,
	inject,
	signal,
	effect,
} from '@angular/core';
import { ScenariosService } from '../../../scenarios.service';
import { Example } from '@prisma/index';
import { FormsModule } from '@angular/forms';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { OutputSchemaFormComponent } from './output-schema-form/output-schema-form.component';
import { OutputSchemaJsonCodeEditorComponent } from './output-schema-json-code-editor/output-schema-json-code-editor.component';
import { OutputSchema, OutputSchemaObject } from '../../../output-schema.type';
import { NzMessageService } from 'ng-zorro-antd/message';
import { RadioGroupPrefDirective } from '../../../../../shared/directives';
import { PreferencesService } from '../../../../../shared/services/preferences.service';
type ScenarioType = Awaited<ReturnType<ScenariosService['getScenario']>> & {
	examples: Example[];
};

@Component({
	selector: 'app-config',
	templateUrl: './config.component.html',
	styleUrl: './config.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		FormsModule,
		NzFormModule,
		NzInputModule,
		NzButtonModule,
		NzPopconfirmModule,
		NzSwitchModule,
		NzRadioModule,
		OutputSchemaFormComponent,
		OutputSchemaJsonCodeEditorComponent,
		RadioGroupPrefDirective,
	],
})
export class ConfigComponent {
	scenario = input<ScenarioType | null>();
	defineOutputSchema = signal(false);
	jsonSchemaEntryMode = signal<'JSON' | 'FORM'>('JSON');
	expectedOutput = signal<OutputSchemaObject | null>(null);

	private service = inject(ScenariosService);
	private message = inject(NzMessageService);
	private preferencesService = inject(PreferencesService);

	constructor() {
		// Initialize expectedOutput from scenario data when scenario changes
		effect(() => {
			const currentScenario = this.scenario();
			this.onUpdateScenario(currentScenario);
		});
	}

	private onUpdateScenario(currentScenario: ScenarioType | null | undefined) {
		this.defineOutputSchema.set(
			currentScenario?.expectedOutputSchema !== null
		);
		if (currentScenario?.expectedOutputSchema) {
			this.expectedOutput.set(
				currentScenario.expectedOutputSchema as any as OutputSchemaObject
			);
		} else {
			this.expectedOutput.set({
				type: 'object',
				properties: {},
				required: [],
			});
		}
	}

	async submitForm() {
		if (!this.scenario()) return;
		await this.service.updateScenario(this.scenario()!.id.toString(), {
			name: this.scenario()!.name,
			expectedOutputSchema: this.expectedOutput(),
			expectedOutputType: this.defineOutputSchema()
				? this.scenario()?.expectedOutputType
				: null,
		});

		this.message.success('Scenario updated successfully');
	}
}

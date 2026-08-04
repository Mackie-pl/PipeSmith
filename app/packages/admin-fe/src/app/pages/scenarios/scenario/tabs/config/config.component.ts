import {
	Component,
	ChangeDetectionStrategy,
	input,
	inject,
	signal,
	computed,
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
import { NzMessageService } from 'ng-zorro-antd/message';
import { RadioGroupPrefDirective } from '@admin/shared/directives';
import { PreferencesService } from '@admin/shared/services/preferences.service';
import type { OutputSchema } from '@be/types/output-schema';
import { asOutputSchema } from '@be/types/output-schema-sanitize';
import {
	isEnum,
	isOutputSchemaObject,
	isString,
} from '@admin/pages/scenarios/output-schema.type';
import { TagsMultiStringInput } from '@admin/shared/components/tags-multi-string-input/tags-multi-string-input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { OutputSchemaAiCreatorService } from './output-schema-ai-creator/output-schema-ai-creator.service';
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
		TagsMultiStringInput,
		NzInputNumberModule,
		NzCheckboxModule,
		NzIconModule,
		NzAlertModule,
	],
})
export class ConfigComponent {
	scenario = input<ScenarioType | null>();
	defineOutputSchema = signal(false);

	/**
	 * A schema is stored but the backend cannot parse it as an OutputSchema.
	 *
	 * These reads used to substitute null for an unparseable schema, so this
	 * state was invisible - the scenario simply looked unconfigured while the
	 * schema sat in the database. The backend now reports the verdict, and this
	 * surfaces it rather than letting the form silently present a schema that
	 * nothing downstream will actually use.
	 */
	schemaInvalid = computed(
		() => this.scenario()?.expectedOutputSchemaValid === false,
	);
	schemaProblems = computed(
		() => this.scenario()?.expectedOutputSchemaErrors ?? [],
	);
	/**
	 * The stored schema was written as plain JSON Schema and the editors are
	 * showing the dialect equivalent. Nothing is saved until Submit, so this says
	 * what the user is looking at rather than reporting a change.
	 */
	schemaNormalized = signal(false);
	jsonSchemaEntryMode = signal<'JSON' | 'FORM'>('JSON');
	expectedOutput = signal<OutputSchema | null>(null);
	aiBusy = signal(false);
	/** JSON syntax error reported by the raw JSON editor, blocks submitting. */
	schemaJsonError = signal<string | null>(null);
	/**
	 * Bumped to force the schema editors to be destroyed and recreated. The JSON
	 * code editor only syncs from its input once (it guards on `initialized` to
	 * break its own change feedback loop), so a programmatic schema change would
	 * otherwise never reach Monaco.
	 */
	schemaEditorKey = signal(0);

	private service = inject(ScenariosService);
	private message = inject(NzMessageService);
	private preferencesService = inject(PreferencesService);
	private aiSchemaCreator = inject(OutputSchemaAiCreatorService);

	constructor() {
		// Initialize expectedOutput from scenario data when scenario changes
		effect(() => {
			const currentScenario = this.scenario();
			this.onUpdateScenario(currentScenario);
		});
	}

	private onUpdateScenario(currentScenario: ScenarioType | null | undefined) {
		const expectedOutputSchema = currentScenario?.expectedOutputSchema;
		this.defineOutputSchema.set(expectedOutputSchema !== null);
		this.schemaJsonError.set(null);

		// A schema already in the dialect comes back by identity, untouched -
		// only something written as plain JSON Schema (TypeBox output, an `anyOf`
		// union, `minimum`/`maximum`) is converted, and nothing is stored until
		// the user submits.
		const normalized = asOutputSchema(expectedOutputSchema);
		this.schemaNormalized.set(
			normalized !== null && normalized !== expectedOutputSchema,
		);
		this.expectedOutput.set(
			normalized ?? {
				type: 'object',
				properties: {},
				required: [],
			},
		);
	}

	changeOutputType() {
		const existing = this.expectedOutput();
		this.schemaJsonError.set(null);
		switch (this.scenario()?.expectedOutputType) {
			case 'JSON':
				this.expectedOutput.set(
					existing ?? {
						type: 'object',
						properties: {},
						required: [],
					},
				);
				break;
			case 'STRING':
				this.expectedOutput.set({
					type: 'string',
				});
				break;
			case 'ENUM':
				this.expectedOutput.set({
					type: 'string',
					enum: [],
				});
				break;
		}
	}

	async deriveSchemaWithAI() {
		const scenario = this.scenario();
		if (!scenario) return;
		this.aiBusy.set(true);
		try {
			const schema = await this.aiSchemaCreator.deriveOutputSchema(
				{
					id: scenario.id,
					name: scenario.name,
					description: scenario.description ?? null,
				},
				this.expectedOutput(),
			);
			if (!schema) return;
			this.expectedOutput.set(schema);
			this.schemaEditorKey.update((key) => key + 1);
			this.message.success(
				'Schema generated. Review it, then press Submit to save.',
			);
		} finally {
			this.aiBusy.set(false);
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

	isEnum = isEnum;
	isString = isString;
	isOutputSchemaObject = isOutputSchemaObject;
}

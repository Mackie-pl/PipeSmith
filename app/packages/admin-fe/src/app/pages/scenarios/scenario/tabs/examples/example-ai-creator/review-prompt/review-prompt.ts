import { isEnum } from '@admin/pages/scenarios/output-schema.type';
import { Scenario } from '@admin/pages/scenarios/scenarios.service';
import { Component, effect, input, linkedSignal, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzInputModule } from 'ng-zorro-antd/input';
import { ExampleWithoutFiles } from '../../examples.connector';

@Component({
	selector: 'app-review-prompt',
	imports: [NzInputModule, FormsModule],
	templateUrl: './review-prompt.html',
	styleUrl: './review-prompt.scss',
})
export class ReviewPrompt {
	scenario = input.required<Scenario>();
	existingExamplesUseMode = input<
		'none' | 'all' | 'last' | 'selected' | 'random'
	>('none');
	existingExamplesUseCount = input<number>(3);
	strategy = input('');
	newExamplesCount = input<number>(20);
	examples = input<ExampleWithoutFiles[]>([]);

	prompt = model<string>('');

	constructor() {
		effect(() => {
			const parts: { title: string; content: string }[] = [];

			// ROLE
			parts.push({
				title: 'ROLE',
				content:
					'You are an expert Data Engineer specializing in "Synthetic Data Generation" for AI evaluation. Your goal is to generate high-quality, diverse, and accurate test cases for a specific AI application, while maintaining strict adherence to the strategy chosen.',
			});
			// OBJECTIVE
			parts.push({
				title: 'OBJECTIVE',
				content: `Generate a list of ${this.newExamplesCount()} test cases. Each test case must consist of:
1. "input": A realistic prompt, query, or text that a user might send to the AI.
2. "expected_output": The perfect, ground-truth response or data structure the AI *should* produce for that input.`,
			});
			// CONTEXT
			parts.push({
				title: 'APPLICATION CONTEXT',
				content: [
					'You are generating data for the following AI evaluation scenario:',
					this.scenario().name,
					this.scenario().description,
				]
					.filter(Boolean)
					.join('\n'),
			});
			// EXPECTED OUTPUT TYPE
			if (this.scenario().expectedOutputType == 'ENUM') {
				// Bound to a local so the isEnum narrowing survives - a repeated
				// this.scenario() call is a fresh expression and would not narrow.
				const outputSchema = this.scenario().expectedOutputSchema;
				parts.push({
					title: 'EXPECTED OUTPUT OPTIONS',
					content: `The "expected_output" must be one of the following options: ${
						isEnum(outputSchema) ? outputSchema.enum.join(', ') : 'N/A'
					}`,
				});
			} else if (this.scenario().expectedOutputType == 'JSON') {
				// TODO: Add JSON Schema
			}
			// STRATEGY
			parts.push({
				title: 'GENERATION STRATEGY (CRITICAL)',
				content: `**Ignore the tone of the Golden Examples.** They are for format reference only.
Your inputs MUST reflect this specific strategy:\n***${this.strategy()}***`,
			});

			// EXISTING EXAMPLES
			if (this.existingExamplesUseMode() !== 'none') {
				const examplesIntro =
					'Use these ONLY to understand how to map inputs to labels.';
				const goldenExamples = this.examples()
					.slice(
						0,
						this.existingExamplesUseMode() === 'all'
							? undefined
							: this.existingExamplesUseCount(),
					)
					.map((ex) => this.stringifyExample(ex))
					.join('\n');
				if (goldenExamples.length) {
					parts.push({
						title: 'GOLDEN EXAMPLES (FORMAT ONLY)',
						content: `${examplesIntro}\n${goldenExamples}`,
					});
				}
			}

			parts.push({
				title: 'CONSTRAINTS',
				content: `1. Diversity: Do not repeat phrasing or entities found in the Golden Examples. Vary the tone, length, and complexity, while adhering to chosen strategy.
2. Logic: The "expected_output" must be logically consistent with the "input". You are acting as the "Ideal Oracle" determining the correct answer.
3. Format: Return ONLY a raw JSON object containing a key "test_cases" which is a list of objects.`,
			});

			parts.push({
				title: 'RESPONSE FORMAT',
				content: `{
  "test_cases": [
    {
      "input": "...",
      "expected_output": "..."
    }
  ]
}`,
			});

			const prompt = parts
				.map((part) => `### ${part.title}\n${part.content}`)
				.join('\n\n');
			this.prompt.set(prompt);
		});
	}

	private stringifyExample(example: ExampleWithoutFiles): string {
		let input = '';
		if (
			example.inputDataType === 'STRING' &&
			typeof example.inputData === 'object' &&
			example.inputData &&
			'text' in example.inputData &&
			typeof example.inputData.text === 'string'
		) {
			input = example.inputData.text || '';
		} else {
			input = JSON.stringify(example.inputData);
		}
		return `- INPUT: ${input}\n- EXPECTED OUTPUT: ${JSON.stringify(example.expectedOutput)}`;
	}
}

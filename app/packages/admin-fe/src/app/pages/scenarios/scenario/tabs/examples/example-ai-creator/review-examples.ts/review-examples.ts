import { Component, input } from '@angular/core';
import { NzTableModule } from 'ng-zorro-antd/table';

@Component({
	selector: 'app-review-examples',
	imports: [NzTableModule],
	templateUrl: './review-examples.html',
	styleUrl: './review-examples.scss',
})
export class ReviewExamples {
	newExamples =
		input.required<{ input: unknown; expected_output: unknown }[]>();
}

import { Component, computed, input } from '@angular/core';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';

@Component({
	selector: 'app-empty',
	imports: [NzEmptyModule, RouterLink, NzButtonModule],
	templateUrl: './empty.component.html',
	styleUrl: './empty.component.scss',
})
export class EmptyComponent {
	// eg. empty/empty-pipeline.svg
	imageFile = input<string>();
	fullImagePath = computed(() => {
		const file = this.imageFile();
		return file ? `images/${file}` : null;
	});

	buttonLink = input<string>();
	buttonText = input<string>('Create Now');
}

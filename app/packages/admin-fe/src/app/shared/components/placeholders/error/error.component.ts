import { Component, input } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzResultModule } from 'ng-zorro-antd/result';
import { RouterLink } from '@angular/router';

@Component({
	selector: 'app-error',
	imports: [NzButtonModule, NzResultModule, RouterLink],
	templateUrl: './error.component.html',
	styleUrl: './error.component.scss',
})
export class ErrorComponent {
	buttonLink = input<string>('/');
	buttonText = input<string>('Back Home');
}

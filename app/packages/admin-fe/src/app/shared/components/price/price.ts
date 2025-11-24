import { Component, computed, input, ResourceRef } from '@angular/core';
import { NzTypographyModule } from 'ng-zorro-antd/typography';

// TODO use https://openexchangerates.org

@Component({
	selector: 'app-price',
	imports: [NzTypographyModule],
	template: `
		@if (minMax().hasValue()) {
			@if (minMax().value()?.max === 0) {
				Free
			} @else {
				@if (minMax().value()?.min === minMax().value()?.max) {
					{{ min() }}$
				} @else {
					{{ min() }} - {{ max() }}$
				}
			}
		}
		@if (minMax().error()) {
			<span nz-typography nzType="danger"
				>error while checking price</span
			>
		}
	`,
	styleUrl: './price.scss',
})
export class Price {
	// minMax is resource with expected nanodolars
	minMax =
		input.required<ResourceRef<{ min: number; max: number } | undefined>>();

	min = computed(() => this.roundSig(this.minMax().value()?.min || 0));
	max = computed(() => this.roundSig(this.minMax().value()?.max || 0));

	roundSig(value: number, sig = 2): number {
		return Number((value / 1_000_000_000).toPrecision(sig));
	}
}

import { Component, ElementRef, model, signal, viewChild } from '@angular/core';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { FormsModule } from '@angular/forms';
@Component({
	selector: 'app-tags-multi-string-input',
	imports: [NzTagModule, NzInputModule, NzIconModule, FormsModule],
	templateUrl: './tags-multi-string-input.html',
	styleUrl: './tags-multi-string-input.scss',
})
export class TagsMultiStringInput {
	tags = model.required<string[]>();

	inputVisible = signal(false);
	inputValue = signal('');

	inputElement = viewChild<ElementRef>('inputElement');

	handleClose(removedTag: string): void {
		this.tags.update((tags) => tags.filter((tag) => tag !== removedTag));
	}

	sliceTagName(tag: string): string {
		const isLongTag = tag.length > 20;
		return isLongTag ? `${tag.slice(0, 20)}...` : tag;
	}

	showInput(): void {
		this.inputVisible.set(true);
		setTimeout(() => {
			this.inputElement()?.nativeElement.focus();
		}, 10);
	}

	handleInputConfirm(): void {
		if (
			this.inputValue() &&
			this.tags().indexOf(this.inputValue()) === -1
		) {
			this.tags.update((tags) => [...tags, this.inputValue()]);
		}
		this.inputValue.set('');
		this.inputVisible.set(false);
	}
}

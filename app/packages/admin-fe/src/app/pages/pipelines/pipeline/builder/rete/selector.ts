import { AreaExtensions } from 'rete-area-plugin';
import type { SelectorEntity } from 'rete-area-plugin/_types/extensions/selectable';
import { ReteService } from './rete-editor';

export class MySelector<
	E extends SelectorEntity,
> extends AreaExtensions.Selector<E> {
	private readonly service: ReteService;

	constructor({ service }: { service: ReteService }) {
		super();
		this.service = service;
	}
	override add(entity: E, accumulate: boolean): Promise<void> {
		super.add(entity, accumulate);
		this.service.selectNode(entity);
		return Promise.resolve();
	}
	override remove(entity: E): Promise<void> {
		super.remove(entity);
		this.service.selectedEntity.set(null);
		return Promise.resolve();
	}
}

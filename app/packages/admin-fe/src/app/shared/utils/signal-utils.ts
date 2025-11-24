import { WritableSignal } from '@angular/core';

export const replaceItemInArrSignal = <T>(
	signal: WritableSignal<T[]>,
	item: T,
	idProp: keyof T = 'id' as keyof T,
) => {
	signal.update((items) => [
		...items.filter((i) => i[idProp] !== item[idProp]),
		item,
	]);
};

export const updateItemInArrSignal = <T>(
	signal: WritableSignal<T[]>,
	itemPartial: Partial<T>,
	idInput?: unknown,
	idProp: keyof T = 'id' as keyof T,
) => {
	signal.update((items) => {
		const id = idInput !== undefined ? idInput : itemPartial[idProp];
		const found = items.find((i) => i[idProp] === id);
		if (!found) {
			return items;
		}
		return [
			...items.filter((i) => i[idProp] !== id),
			{
				...found,
				...itemPartial,
			},
		];
	});
};

export const updateOrCreateItemInArrSignal = <T>(
	signal: WritableSignal<T[]>,
	item: T,
	idProp: keyof T = 'id' as keyof T,
) => {
	signal.update((items) => {
		const id = item[idProp];
		const found = items.find((i) => i[idProp] === id);
		if (!found) {
			return [...items, item];
		}
		return [
			...items.filter((i) => i[idProp] !== id),
			{
				...found,
				...item,
			},
		];
	});
};

import { expect, test } from 'bun:test';
import { exampleInputCharsCount } from './example-chars-count';

test('counts structured example inputs without losing nested fields', () => {
	const input = { city: 'Dopiewo', results: [{ title: 'Gminna Biblioteka Publiczna', score: 0.8, open: true, address: null }] };
	expect(exampleInputCharsCount(input)).toBe(JSON.stringify(input).length);
	expect(exampleInputCharsCount({ text: input })).toBe(JSON.stringify({ text: input }).length);
	expect(exampleInputCharsCount([input])).toBe(JSON.stringify([input]).length);
});

test('preserves text and empty object character counts', () => {
	expect(exampleInputCharsCount('Dopiewo')).toBe(7);
	expect(exampleInputCharsCount({ text: 'Dopiewo' })).toBe(7);
	expect(exampleInputCharsCount({ text: '' })).toBe(0);
	expect(exampleInputCharsCount({})).toBe(0);
});

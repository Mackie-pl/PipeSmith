import { describe, expect, it } from 'bun:test';
import { parseInputContent } from './input-content';

describe('example input content', () => {
	it('preserves nested JSON values for create and update', () => {
		const input = { city: 'Dopiewo', results: [{ title: 'Biblioteka', count: 2, active: false, address: null }], text: { source: 'search' } };
		expect(parseInputContent(JSON.stringify(input), 'json')).toEqual(input);
		expect(parseInputContent('{}', 'json')).toEqual({});
	});

	it('keeps prose containing JSON unchanged in text mode', () => {
		const input = 'Miasto/gmina: Dopiewo\nWyniki wyszukiwania:\n[{"title":"Biblioteka"}]';
		expect(parseInputContent(input, 'text')).toBe(input);
		expect(() => parseInputContent(input, 'json')).toThrow('Enter valid JSON');
	});

	it('rejects malformed JSON and values without named fields', () => {
		for (const input of ['', '{', '{"city":}', '{"city":"Dopiewo",}']) {
			expect(() => parseInputContent(input, 'json')).toThrow('Enter valid JSON');
		}
		for (const input of ['null', 'false', '1', '"text"', '[]']) {
			expect(() => parseInputContent(input, 'json')).toThrow('Enter a JSON object');
		}
	});
});

import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { OutputSchema } from '@be/types/output-schema';
import { sanitizeToOutputSchema } from '@be/types/output-schema-sanitize';

/**
 * Turns a pasted TypeBox definition, e.g.
 *
 *   Type.Object({ title: Type.String() })
 *
 * into an output schema, with no LLM involved.
 *
 * The source is parsed with a deliberately tiny expression grammar - property
 * access on a known root, calls, and literal data - and the real TypeBox
 * constructors are then invoked. Nothing else parses, so pasted text cannot
 * execute arbitrary code the way `eval` / `new Function` would allow.
 */

const ROOTS: Record<string, unknown> = { Type, t: Type, T: Type };

const MAX_SOURCE_LENGTH = 20_000;
const MAX_NODES = 2_000;

const PUNCTUATION = new Set([
	'.',
	',',
	'(',
	')',
	'[',
	']',
	'{',
	'}',
	':',
	// Only meaningful in the optional `const Foo = ...` preamble and a trailing `;`,
	// but they must tokenize or those inputs fail before the parser sees them.
	'=',
	';',
]);

class TypeBoxSourceError extends Error {}

/**
 * Stands in for anything the pasted snippet references but does not define -
 * external constants (ISO_DAY), helper functions (orNull(...)), imported
 * sub-schemas (PriceSchema). Parsing continues so that every missing name can be
 * reported at once instead of failing at the first one.
 */
const UNRESOLVED = Symbol('unresolved');

const isUnresolved = (value: unknown) => value === UNRESOLVED;

interface Token {
	kind: 'punct' | 'ident' | 'string' | 'number';
	value: string;
	/** Decoded value for string / number literals. */
	literal?: string | number;
	pos: number;
}

const tokenize = (source: string): Token[] => {
	const tokens: Token[] = [];
	let i = 0;

	while (i < source.length) {
		const char = source[i];

		if (/\s/.test(char)) {
			i++;
			continue;
		}

		// Comments
		if (char === '/' && source[i + 1] === '/') {
			const end = source.indexOf('\n', i);
			i = end === -1 ? source.length : end;
			continue;
		}
		if (char === '/' && source[i + 1] === '*') {
			const end = source.indexOf('*/', i + 2);
			if (end === -1)
				throw new TypeBoxSourceError('Unterminated block comment');
			i = end + 2;
			continue;
		}

		if (PUNCTUATION.has(char)) {
			tokens.push({ kind: 'punct', value: char, pos: i });
			i++;
			continue;
		}

		// Strings: ' " and ` (no interpolation)
		if (char === '"' || char === "'" || char === '`') {
			const quote = char;
			let value = '';
			i++;
			while (i < source.length && source[i] !== quote) {
				if (source[i] === '\\') {
					const escape = source[i + 1];
					const simple: Record<string, string> = {
						n: '\n',
						t: '\t',
						r: '\r',
						b: '\b',
						f: '\f',
						v: '\v',
						'0': '\0',
					};
					value += simple[escape] ?? escape;
					i += 2;
					continue;
				}
				if (quote === '`' && source[i] === '$' && source[i + 1] === '{') {
					throw new TypeBoxSourceError(
						'Template interpolation is not supported',
					);
				}
				value += source[i];
				i++;
			}
			if (i >= source.length)
				throw new TypeBoxSourceError('Unterminated string literal');
			i++; // closing quote
			tokens.push({ kind: 'string', value, literal: value, pos: i });
			continue;
		}

		// Numbers (a leading '-' is handled by the parser)
		if (/[0-9]/.test(char)) {
			let raw = '';
			while (i < source.length && /[0-9._eE+-]/.test(source[i])) {
				// Stop at a '-'/'+' that is not part of an exponent.
				if (
					(source[i] === '-' || source[i] === '+') &&
					!/[eE]/.test(source[i - 1] ?? '')
				)
					break;
				raw += source[i];
				i++;
			}
			const parsed = Number(raw);
			if (Number.isNaN(parsed))
				throw new TypeBoxSourceError(`Invalid number "${raw}"`);
			tokens.push({ kind: 'number', value: raw, literal: parsed, pos: i });
			continue;
		}

		if (char === '-') {
			tokens.push({ kind: 'punct', value: '-', pos: i });
			i++;
			continue;
		}

		if (/[A-Za-z_$]/.test(char)) {
			let raw = '';
			while (i < source.length && /[A-Za-z0-9_$]/.test(source[i])) {
				raw += source[i];
				i++;
			}
			tokens.push({ kind: 'ident', value: raw, pos: i });
			continue;
		}

		throw new TypeBoxSourceError(
			`Unexpected character "${char}" at position ${i}`,
		);
	}

	return tokens;
};

class Parser {
	private index = 0;
	private nodes = 0;
	/** Names the snippet references but does not define. */
	readonly unresolved = new Set<string>();

	constructor(private readonly tokens: Token[]) {}

	private peek(offset = 0): Token | undefined {
		return this.tokens[this.index + offset];
	}

	private next(): Token {
		const token = this.tokens[this.index++];
		if (!token) throw new TypeBoxSourceError('Unexpected end of input');
		return token;
	}

	private expect(value: string): Token {
		const token = this.next();
		if (token.value !== value) {
			throw new TypeBoxSourceError(
				`Expected "${value}" but found "${token.value}"`,
			);
		}
		return token;
	}

	private isPunct(value: string, offset = 0) {
		const token = this.peek(offset);
		return token?.kind === 'punct' && token.value === value;
	}

	private budget() {
		if (++this.nodes > MAX_NODES)
			throw new TypeBoxSourceError('Definition is too large to parse');
	}

	/** Skips an optional `export const Foo =` preamble. */
	skipAssignmentPreamble() {
		const first = this.peek();
		if (first?.kind !== 'ident') return;

		let offset = 0;
		if (this.peek(offset)?.value === 'export') offset++;
		const declaration = this.peek(offset)?.value;
		if (
			declaration === 'const' ||
			declaration === 'let' ||
			declaration === 'var'
		) {
			offset++;
			if (this.peek(offset)?.kind !== 'ident') return;
			offset++;
			// A `=` is punctuation we do not tokenize, so the next token after the
			// name is whatever followed it; bail out unless this really looks like
			// an assignment we can skip.
			if (this.peek(offset)?.value !== '=') return;
			offset++;
			this.index += offset;
		}
	}

	parseExpression(): unknown {
		this.budget();
		const token = this.peek();
		if (!token) throw new TypeBoxSourceError('Unexpected end of input');

		if (token.kind === 'punct') {
			if (token.value === '{') return this.parseObject();
			if (token.value === '[') return this.parseArray();
			if (token.value === '-') {
				this.next();
				const number = this.next();
				if (number.kind !== 'number')
					throw new TypeBoxSourceError('Expected a number after "-"');
				return -(number.literal as number);
			}
		}

		if (token.kind === 'string' || token.kind === 'number') {
			this.next();
			return token.literal;
		}

		if (token.kind === 'ident') {
			if (token.value === 'true') return (this.next(), true);
			if (token.value === 'false') return (this.next(), false);
			if (token.value === 'null') return (this.next(), null);
			if (token.value === 'undefined') return (this.next(), undefined);
			return this.parseMemberChain();
		}

		throw new TypeBoxSourceError(`Unexpected token "${token.value}"`);
	}

	private parseObject(): Record<string, unknown> | typeof UNRESOLVED {
		this.expect('{');
		const result: Record<string, unknown> = {};
		let unresolved = false;

		while (!this.isPunct('}')) {
			// Spread: `{ ...ISO_DAY, description: NOTE }`
			if (this.isPunct('.') && this.isPunct('.', 1) && this.isPunct('.', 2)) {
				this.next();
				this.next();
				this.next();
				const spread = this.parseExpression();
				if (isUnresolved(spread)) unresolved = true;
				else if (spread && typeof spread === 'object')
					Object.assign(result, spread);
				if (this.isPunct(',')) this.next();
				else break;
				continue;
			}

			const key = this.next();
			if (key.kind !== 'ident' && key.kind !== 'string') {
				throw new TypeBoxSourceError(
					`Expected a property name but found "${key.value}"`,
				);
			}
			this.expect(':');
			const value = this.parseExpression();
			if (isUnresolved(value)) unresolved = true;
			else result[key.value] = value;
			if (this.isPunct(',')) this.next();
			else break;
		}
		this.expect('}');
		return unresolved ? UNRESOLVED : result;
	}

	private parseArray(): unknown[] | typeof UNRESOLVED {
		this.expect('[');
		const result: unknown[] = [];
		let unresolved = false;

		while (!this.isPunct(']')) {
			const value = this.parseExpression();
			if (isUnresolved(value)) unresolved = true;
			else result.push(value);
			if (this.isPunct(',')) this.next();
			else break;
		}
		this.expect(']');
		return unresolved ? UNRESOLVED : result;
	}

	/** `Type.Object({...})`, `Type.Optional(Type.String())`, ... */
	private parseMemberChain(): unknown {
		const root = this.next();
		const known = root.value in ROOTS;
		if (!known) this.unresolved.add(root.value);

		let current: unknown = known ? ROOTS[root.value] : UNRESOLVED;
		let path = root.value;

		for (;;) {
			if (this.isPunct('.')) {
				this.next();
				const property = this.next();
				if (property.kind !== 'ident') {
					throw new TypeBoxSourceError(
						`Expected a property name after "${path}."`,
					);
				}
				path += `.${property.value}`;
				if (isUnresolved(current)) continue;
				if (
					current === null ||
					(typeof current !== 'object' && typeof current !== 'function') ||
					!(property.value in (current as object))
				) {
					throw new TypeBoxSourceError(`"${path}" is not a TypeBox type`);
				}
				current = (current as Record<string, unknown>)[property.value];
				continue;
			}

			if (this.isPunct('(')) {
				this.next();
				const args: unknown[] = [];
				let argUnresolved = false;
				while (!this.isPunct(')')) {
					const arg = this.parseExpression();
					if (isUnresolved(arg)) argUnresolved = true;
					args.push(arg);
					if (this.isPunct(',')) this.next();
					else break;
				}
				this.expect(')');
				// Never invoke TypeBox with placeholder arguments - the snippet is
				// going to be reported as unresolvable anyway.
				if (isUnresolved(current) || argUnresolved) {
					current = UNRESOLVED;
					continue;
				}
				if (typeof current !== 'function') {
					throw new TypeBoxSourceError(`"${path}" is not callable`);
				}
				current = (current as (...a: unknown[]) => unknown)(...args);
				continue;
			}

			break;
		}

		return current;
	}

	atEnd() {
		// A trailing `;` or `,` is fine.
		while (this.isPunct(';') || this.isPunct(',')) this.next();
		return this.index >= this.tokens.length;
	}
}

export type TypeBoxSourceResult =
	| { ok: true; schema: OutputSchema }
	| {
			ok: false;
			error: string;
			/**
			 * Names the snippet referenced but did not define. When non-empty the
			 * definition is not convertible locally by construction, and the caller
			 * should offer the model-backed path instead.
			 */
			unresolved: string[];
	  };

export const outputSchemaFromTypeBoxSource = (
	source: string,
): TypeBoxSourceResult => {
	const trimmed = source.trim();
	if (!trimmed)
		return {
			ok: false,
			error: 'Paste a TypeBox definition first.',
			unresolved: [],
		};
	if (trimmed.length > MAX_SOURCE_LENGTH) {
		return {
			ok: false,
			error: 'That definition is too long to parse.',
			unresolved: [],
		};
	}

	let evaluated: unknown;
	let unresolved: string[] = [];
	try {
		// `;` is not part of the grammar but commonly trails a pasted definition.
		const parser = new Parser(tokenize(trimmed.replace(/;\s*$/, '')));
		parser.skipAssignmentPreamble();
		evaluated = parser.parseExpression();
		unresolved = [...parser.unresolved];

		if (unresolved.length) {
			const shown = unresolved.slice(0, 6).join(', ');
			const rest =
				unresolved.length > 6 ? ` and ${unresolved.length - 6} more` : '';
			return {
				ok: false,
				unresolved,
				error: `This definition references ${shown}${rest}, which are not part of the snippet, so it cannot be converted locally.`,
			};
		}
		if (!parser.atEnd()) {
			return {
				ok: false,
				unresolved,
				error: 'Paste a single TypeBox definition and nothing else.',
			};
		}
	} catch (error) {
		return {
			ok: false,
			unresolved,
			error:
				error instanceof Error
					? error.message
					: 'Could not parse that TypeBox definition.',
		};
	}

	if (!evaluated || typeof evaluated !== 'object') {
		return {
			ok: false,
			unresolved,
			error: 'That expression did not produce a schema.',
		};
	}

	// TypeBox keeps its metadata on symbol keys; the round-trip drops them.
	const plain = JSON.parse(JSON.stringify(evaluated)) as unknown;
	const sanitized = sanitizeToOutputSchema(plain);

	if (!sanitized || !Value.Check(OutputSchema, sanitized)) {
		return {
			ok: false,
			unresolved,
			error: 'That definition uses types this schema format cannot express.',
		};
	}
	if (sanitized.type !== 'object') {
		return {
			ok: false,
			unresolved,
			error: `The schema must have an object at its root, got "${sanitized.type}".`,
		};
	}

	return { ok: true, schema: sanitized };
};

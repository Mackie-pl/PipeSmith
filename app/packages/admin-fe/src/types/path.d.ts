declare module 'path' {
	export function basename(p: string, ext?: string): string;
	export function dirname(p: string): string;
	export function extname(p: string): string;
	export function join(...paths: string[]): string;
	export function normalize(p: string): string;
	export function parse(pathString: string): {
		root: string;
		dir: string;
		base: string;
		ext: string;
		name: string;
	};
	export function relative(from: string, to: string): string;
	export function resolve(...pathSegments: string[]): string;

	// Add any other path functions you need
}

declare module Buffer {
	export function from(
		arg: string | number[] | Uint8Array | ArrayLike<number>,
		encoding?: 'hex',
	): Buffer;
}

declare type Buffer = {
	from(
		arg: string | number[] | Uint8Array | ArrayLike<number>,
		encoding?: 'hex',
	): Buffer;
};

declare module process {
	export const pid: number;
	export const env: Record<string, string>;
}

declare type process = {
	pid: number;
	env: Record<string, string>;
};

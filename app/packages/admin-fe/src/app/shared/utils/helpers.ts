export const timeout = (ms: number = 0) =>
	new Promise((resolve) => setTimeout(resolve, ms));

export const truncate = (str: string, maxLength: number = 20) => {
	if (str.length > maxLength) {
		return str.slice(0, maxLength) + '...';
	}
	return str;
};

export function notEmpty<TValue>(
	value: TValue | null | undefined,
): value is TValue {
	return value !== null && value !== undefined;
}

export function randomId(length: number = 32) {
	const chars =
		'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
	let result = '';
	for (let i = 0; i < length; i++) {
		result += chars.charAt(Math.floor(Math.random() * chars.length));
	}
	return result;
}

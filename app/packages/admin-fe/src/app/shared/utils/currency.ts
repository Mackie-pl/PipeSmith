export const decimalToMNanoDollars = (decimal: number | string | undefined) => {
	if (!decimal) {
		return 0;
	}
	const num = typeof decimal === 'string' ? parseFloat(decimal) : decimal;
	return Math.round(num * 1_000_000_000);
};

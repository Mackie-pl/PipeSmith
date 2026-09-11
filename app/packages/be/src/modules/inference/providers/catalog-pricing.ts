export function catalogPriceToNanos(decimal: string | undefined, required = false): number {
  if (decimal === undefined && !required) return 0;
  const value = decimal === undefined || decimal.trim() === '' ? NaN : Number(decimal);
  const nanos = Math.round(value * 1e9);
  if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(nanos)) {
    throw new Error('Catalog pricing is missing, variable or invalid; configure a verified cost profile in the provider settings.');
  }
  return nanos;
}

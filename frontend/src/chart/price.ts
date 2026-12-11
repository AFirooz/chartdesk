// One price format for the axis, the crosshair, the legend and drawing labels:
// fixed decimals with thousands separators, e.g. 104,250.00.

const formats = new Map<number, Intl.NumberFormat>();

export function formatPrice(value: number, precision: number): string {
  let format = formats.get(precision);
  if (!format) {
    format = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: precision,
      maximumFractionDigits: precision,
    });
    formats.set(precision, format);
  }
  return format.format(value);
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });

/**
 * An indicator value as its pane reads it: like a price of the symbol, compact
 * (12.35M, for volumes), or with a fixed number of decimals.
 */
export function formatValue(value: number, format: 'price' | 'compact' | number, precision: number): string {
  if (format === 'compact') return compact.format(value);
  return formatPrice(value, format === 'price' ? precision : format);
}

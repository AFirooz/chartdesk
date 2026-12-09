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

// Reading a #rrggbb colour, for the code that mixes or weighs its parts.

/** The red, green and blue of a #rrggbb colour, each 0 to 255. */
export function channels(hex: string): [red: number, green: number, blue: number] {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

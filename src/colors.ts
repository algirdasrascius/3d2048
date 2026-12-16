const PALETTE: Record<number, [string, string]> = {
  // value: [background, text]
  2: ['#e8edf5', '#2b3340'],
  4: ['#cfe0f7', '#2b3340'],
  8: ['#7fd1c7', '#0f2a2a'],
  16: ['#3fb8a8', '#ffffff'],
  32: ['#f2c14e', '#3a2a00'],
  64: ['#f08a4b', '#ffffff'],
  128: ['#e5554f', '#ffffff'],
  256: ['#c23b7a', '#ffffff'],
  512: ['#8e44ad', '#ffffff'],
  1024: ['#5b4bd6', '#ffffff'],
  2048: ['#2f6fe0', '#ffffff'],
};

export function tileColors(value: number): { bg: string; fg: string } {
  const c = PALETTE[value] ?? ['#1b1f2a', '#ffd84d'];
  return { bg: c[0], fg: c[1] };
}

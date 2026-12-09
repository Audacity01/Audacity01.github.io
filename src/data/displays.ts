export interface DisplaySpec { id: 'ultrawide' | 'laptop'; os: 'Windows' | 'macOS'; label: string; diagonalIn: number; resolution: readonly [number, number] }
export const displays = {
  ultrawide: { id: 'ultrawide', os: 'Windows', label: '34″ ultrawide', diagonalIn: 34,   resolution: [3440, 1440] },
  laptop:    { id: 'laptop',    os: 'macOS',   label: '13.3″ laptop',  diagonalIn: 13.3, resolution: [2560, 1600] },
} as const satisfies Record<string, DisplaySpec>;

/** Inch mark for the display spec labels ("Windows · 34″"). Only JetBrains Mono has the glyph, so use it in mono text only. */
export const inchMark = '″';

/** Physical size from diagonal and pixel aspect (square pixels). 34″ 43:18 gives 796.62 × 333.47 mm; 13.3″ 16:10 gives 286.47 × 179.05 mm. */
export function physicalSize(d: DisplaySpec): { w: number; h: number } {
  const [px, py] = d.resolution; const diag = Math.hypot(px, py); const mm = d.diagonalIn * 25.4;
  return { w: (mm * px) / diag, h: (mm * py) / diag };
}

/** Desk arrangement: laptop to the right, its top edge 170 mm below the ultrawide's top. Gap is visual only. */
export const arrangement = { gapMm: 16, laptopTopOffsetMm: 170 } as const;

export interface Rect { x: number; y: number; w: number; h: number }
export function deskLayout() {
  const uw = physicalSize(displays.ultrawide), lt = physicalSize(displays.laptop);
  const ultrawide: Rect = { x: 0, y: 0, w: uw.w, h: uw.h };
  const laptop: Rect = { x: uw.w + arrangement.gapMm, y: arrangement.laptopTopOffsetMm, w: lt.w, h: lt.h };
  const y0 = Math.max(ultrawide.y, laptop.y), y1 = Math.min(ultrawide.y + ultrawide.h, laptop.y + laptop.h);
  return { ultrawide, laptop, seam: { y0, y1, length: Math.max(0, y1 - y0) } }; // seam = 170 to 333.47 (163.47 mm)
}
export type DeskLayout = ReturnType<typeof deskLayout>;   // used by src/lib/crossing.ts (U6)

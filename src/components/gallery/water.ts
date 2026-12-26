export const plantCount = (mobile: boolean) => (mobile ? 20 : 34);
export const emergeAt = (now: number, random: number) => now + 40 + random * 640;
export const freshScatter = (next: number | undefined, handled: number) =>
  next !== undefined && next > handled;

import { expect, it } from 'vitest';
import { plantCount, emergeAt, freshScatter } from '@/components/gallery/water';

it('keeps the botanical density without the star layer', () => {
  expect(plantCount(false)).toBe(34);
  expect(plantCount(true)).toBe(20);
});
it('ignores a signal already present on mount or consumed before surfacing', () => {
  expect(freshScatter(5, 5)).toBe(false);
  expect(freshScatter(6, 5)).toBe(true);
  expect(freshScatter(undefined, 6)).toBe(false);
});
it('uses independent delays between 40 and 680ms', () => {
  expect(emergeAt(100, 0)).toBe(140);
  expect(emergeAt(100, 0.5)).toBe(460);
  expect(emergeAt(100, 1)).toBe(780);
});

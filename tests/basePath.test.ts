import { describe, expect, it } from 'vitest';
import { normalizeBasePath, withBasePath } from '@/lib/basePath';

describe('basePath normalization and asset prefixing', () => {
  it('returns empty string for empty, whitespace, or root slash', () => {
    expect(normalizeBasePath(undefined)).toBe('');
    expect(normalizeBasePath('')).toBe('');
    expect(normalizeBasePath('   ')).toBe('');
    expect(normalizeBasePath('/')).toBe('');
    expect(normalizeBasePath('///')).toBe('');
  });

  it('normalizes leading and trailing slashes cleanly', () => {
    expect(normalizeBasePath('/portfolio')).toBe('/portfolio');
    expect(normalizeBasePath('/portfolio/')).toBe('/portfolio');
    expect(normalizeBasePath('portfolio/')).toBe('/portfolio');
    expect(normalizeBasePath('//portfolio///sub//')).toBe('/portfolio/sub');
  });

  it('prefixes local asset paths safely and leaves external or hash URLs untouched', () => {
    expect(withBasePath('/resume.pdf', '')).toBe('/resume.pdf');
    expect(withBasePath('resume.pdf', '/portfolio')).toBe('/portfolio/resume.pdf');
    expect(withBasePath('/resume.pdf', '/portfolio/')).toBe('/portfolio/resume.pdf');
    expect(withBasePath('/portfolio/resume.pdf', '/portfolio')).toBe('/portfolio/resume.pdf');
    expect(withBasePath('https://example.com/a', '/portfolio')).toBe('https://example.com/a');
    expect(withBasePath('#gallery', '/portfolio')).toBe('#gallery');
    expect(withBasePath('mailto:test@example.com', '/portfolio')).toBe('mailto:test@example.com');
  });
});

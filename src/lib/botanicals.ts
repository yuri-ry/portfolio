import { withBasePath } from './basePath';

export const kinds = ['slice', 'whole', 'leaf', 'blossom'] as const;
export type Botanical = (typeof kinds)[number];

export function botanicalUrl(kind: Botanical, base?: string) {
  return withBasePath(`/art/botanicals/yuzu-${kind}.webp`, base);
}

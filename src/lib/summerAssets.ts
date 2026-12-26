import { withBasePath } from './basePath';
import { botanicalUrl, kinds as botanicalKinds, type Botanical } from './botanicals';

export type SummerRequiredAssetKey =
  | 'cloudsLeft'
  | 'cloudsRight'
  | 'distantIsland'
  | 'shorelineSand'
  | 'yuzuPetal';

export type SummerOptionalAssetKey = 'yuzuSliceAngled';

export type SummerAssetKey = SummerRequiredAssetKey | SummerOptionalAssetKey;

export interface SummerAssetSpec {
  readonly key: SummerAssetKey;
  readonly relativePath: string;
  readonly required: boolean;
  readonly width: number;
  readonly height: number;
  readonly mobileMaxWidth: number;
  readonly hasAlpha: boolean;
  readonly description: string;
}

export const SUMMER_ASSET_SPECS: readonly SummerAssetSpec[] = [
  {
    key: 'cloudsLeft',
    relativePath: '/art/summer-dive/clouds-left.webp',
    required: true,
    width: 1536,
    height: 1024,
    mobileMaxWidth: 1024,
    hasAlpha: true,
    description: '左侧盛夏主积云层（透明底，无柚子）',
  },
  {
    key: 'cloudsRight',
    relativePath: '/art/summer-dive/clouds-right.webp',
    required: true,
    width: 1536,
    height: 1024,
    mobileMaxWidth: 1024,
    hasAlpha: true,
    description: '右侧逆光积云与高空卷云丝带（透明底，无柚子）',
  },
  {
    key: 'distantIsland',
    relativePath: '/art/summer-dive/distant-island-lighthouse.webp',
    required: true,
    width: 1024,
    height: 512,
    mobileMaxWidth: 1024,
    hasAlpha: true,
    description: '左侧远景青绿海岛与白灯塔（透明底）',
  },
  {
    key: 'shorelineSand',
    relativePath: '/art/summer-dive/shoreline-sand-foam.webp',
    required: true,
    width: 1536,
    height: 1024,
    mobileMaxWidth: 1024,
    hasAlpha: true,
    description: '近岸湿沙浅滩与透明海沫（羽化透明底，无柚子）',
  },
  {
    key: 'yuzuPetal',
    relativePath: '/art/summer-dive/yuzu-petal.webp',
    required: true,
    width: 512,
    height: 512,
    mobileMaxWidth: 512,
    hasAlpha: true,
    description: '独立白色柚子花瓣（透明底）',
  },
  {
    key: 'yuzuSliceAngled',
    relativePath: '/art/summer-dive/yuzu-slice-angled.png',
    required: false,
    width: 768,
    height: 768,
    mobileMaxWidth: 512,
    hasAlpha: true,
    description: '可选三分之四视角厚切柚片（按实拍需求启用）',
  },
] as const;

export const REQUIRED_SUMMER_ASSET_KEYS: readonly SummerRequiredAssetKey[] = SUMMER_ASSET_SPECS
  .filter((spec): spec is SummerAssetSpec & { key: SummerRequiredAssetKey } => spec.required)
  .map((spec) => spec.key);

const SPEC_BY_KEY = new Map<SummerAssetKey, SummerAssetSpec>(
  SUMMER_ASSET_SPECS.map((spec) => [spec.key, spec]),
);

export function getSummerAssetSpec(key: SummerAssetKey): SummerAssetSpec {
  return SPEC_BY_KEY.get(key)!;
}

export function summerAssetUrl(key: SummerAssetKey): string {
  return withBasePath(getSummerAssetSpec(key).relativePath);
}

export function getRequiredSummerAssetUrls(): Record<SummerRequiredAssetKey, string> {
  return {
    cloudsLeft: summerAssetUrl('cloudsLeft'),
    cloudsRight: summerAssetUrl('cloudsRight'),
    distantIsland: summerAssetUrl('distantIsland'),
    shorelineSand: summerAssetUrl('shorelineSand'),
    yuzuPetal: summerAssetUrl('yuzuPetal'),
  };
}

export function getAllDiveTextureManifest(): Array<{
  id: string;
  url: string;
  required: boolean;
  mobileMaxWidth: number;
}> {
  const botanicals = botanicalKinds.map((kind: Botanical) => ({
    id: `botanical:${kind}`,
    url: botanicalUrl(kind),
    required: true,
    mobileMaxWidth: 512,
  }));
  const summer = SUMMER_ASSET_SPECS.map((spec) => ({
    id: `summer:${spec.key}`,
    url: withBasePath(spec.relativePath),
    required: spec.required,
    mobileMaxWidth: spec.mobileMaxWidth,
  }));
  return [...botanicals, ...summer];
}

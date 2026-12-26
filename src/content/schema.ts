import { z } from 'zod';

export const ProjectWeightSchema = z.enum(['L', 'M', 'S']);
export type ProjectWeight = z.infer<typeof ProjectWeightSchema>;

export const ProjectThemeIdSchema = z.enum([
  'citrus-editorial',
  'obsidian-terminal',
  'blueprint-lab',
  'warm-paper',
  'magazine-ivory',
  'studio-slate',
  'lab-mint',
]);
export type ProjectThemeId = z.infer<typeof ProjectThemeIdSchema>;

export const ProjectStatusSchema = z.enum(['shipped', 'iterating', 'prototype']);
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;

export const ArtworkPatternSchema = z.enum([
  'orbital-nodes',
  'signal-grid',
  'flow-ribbons',
  'modular-blocks',
]);
export type ArtworkPattern = z.infer<typeof ArtworkPatternSchema>;

export const ProjectExperienceModeSchema = z.enum(['custom', 'standalone-html', 'editorial']);
export type ProjectExperienceMode = z.infer<typeof ProjectExperienceModeSchema>;

export const ProjectVideoMetaSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(6).max(260),
  thumbnailUrl: z.string().trim().regex(/^\/[^\s]+$/),
  uploadDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  duration: z.string().trim().regex(/^PT[0-9HMS]+$/),
  mp4Url: z.string().trim().regex(/^\/[^\s]+$/).optional(),
  webmUrl: z.string().trim().regex(/^\/[^\s]+$/).optional(),
});
export type ProjectVideoMeta = z.infer<typeof ProjectVideoMetaSchema>;

export const ProjectFrontmatterSchema = z.object({
  slug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug 仅允许小写字母、数字与短横线（VR-001）'),
  title: z.string().trim().min(1, 'title 不能为空').max(40, 'title 不得超过 40 字符（VR-002）'),
  subtitle: z.string().trim().max(60, 'subtitle 不得超过 60 字符').optional(),
  weight: ProjectWeightSchema,
  order: z.number().int('order 必须为整数').min(1, 'order 必须 >= 1（VR-004）'),
  theme: ProjectThemeIdSchema,
  accentColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'accentColor 必须为 6 位 HEX 颜色，如 #5B7A11（VR-006）'),
  artworkPattern: ArtworkPatternSchema.optional(),
  experience: ProjectExperienceModeSchema.optional(),
  appUrl: z
    .string()
    .trim()
    .regex(/^\/[^\s]+$/, 'appUrl 若填写必须为 / 开头的 public 静态路径')
    .optional(),
  bubbleIcon: z
    .string()
    .trim()
    .regex(/^\/[^\s]+$/, 'bubbleIcon 若填写必须为 / 开头的 public 静态路径')
    .optional(),
  video: ProjectVideoMetaSchema.optional(),
  category: z.string().trim().min(1).max(16, 'category 不得超过 16 字符（VR-007）'),
  tags: z
    .array(z.string().trim().min(1).max(18, '单个 tag 不得超过 18 字符（VR-007）'))
    .min(1, '至少填写 1 个 tag（VR-007）')
    .max(6, '最多填写 6 个 tag（VR-007）'),
  summary: z
    .string()
    .trim()
    .min(10, 'summary 至少 10 字符（VR-008）')
    .max(160, 'summary 不得超过 160 字符（VR-008）'),
  outcome: z
    .string()
    .trim()
    .min(6, 'outcome 至少 6 字符（VR-008）')
    .max(90, 'outcome 不得超过 90 字符（VR-008）'),
  period: z.string().trim().min(1, 'period 不能为空（VR-009）').max(40),
  role: z.string().trim().min(1, 'role 不能为空（VR-009）').max(40),
  status: ProjectStatusSchema,
  cover: z
    .string()
    .trim()
    .regex(/^\/[^\s]+$/, 'cover 若填写必须为 / 开头的 public 静态路径（VR-010）')
    .optional(),
  isSkeletonPlaceholder: z.boolean().optional(),
});

export type ProjectFrontmatter = z.infer<typeof ProjectFrontmatterSchema>;

export interface ProjectMeta extends ProjectFrontmatter {
  indexLabel: string;
}

export interface ProjectDetail extends ProjectMeta {
  body: string;
}

export const WEIGHT_LABELS: Record<ProjectWeight, string> = {
  L: '旗舰案例',
  M: '核心项目',
  S: '创意小品',
};

export const STATUS_LABELS: Record<ProjectStatus, string> = {
  shipped: '已落地验证',
  iterating: '持续演进',
  prototype: '创意实验',
};

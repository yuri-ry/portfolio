import { describe, expect, it } from 'vitest';
import { ProjectFrontmatterSchema } from '@/content/schema';

const validBase = {
  slug: 'personal-context-os',
  title: 'Personal Context OS',
  weight: 'L',
  order: 1,
  theme: 'citrus-editorial',
  accentColor: '#5B7A11',
  category: 'AI 系统',
  tags: ['上下文工程', '知识库'],
  summary: '把碎片化多轮对话沉淀为可追溯、可复用的跨项目个人上下文操作系统。',
  outcome: '打通对话捕获→结构化基线→跨项目检索与按需复用闭环。',
  period: '2026.07 — 持续迭代',
  role: '架构设计 · 全链路落地',
  status: 'shipped',
};

describe('ProjectFrontmatterSchema (VR-001 ~ VR-010)', () => {
  it('accepts valid frontmatter with optional cover and subtitle', () => {
    const res = ProjectFrontmatterSchema.safeParse({
      ...validBase,
      subtitle: '个人上下文操作系统',
      cover: '/projects/personal-context-os/cover.png',
    });
    expect(res.success).toBe(true);
  });

  it('rejects invalid slug format (VR-001)', () => {
    expect(ProjectFrontmatterSchema.safeParse({ ...validBase, slug: 'Bad_Slug!' }).success).toBe(
      false,
    );
  });

  it('rejects missing required fields and out-of-range title (VR-002)', () => {
    const { title, ...missingTitle } = validBase;
    void title;
    expect(ProjectFrontmatterSchema.safeParse(missingTitle).success).toBe(false);
    expect(ProjectFrontmatterSchema.safeParse({ ...validBase, title: 'a'.repeat(41) }).success).toBe(
      false,
    );
  });

  it('rejects invalid weight, order, theme, and non-hex accentColor', () => {
    expect(ProjectFrontmatterSchema.safeParse({ ...validBase, weight: 'XL' }).success).toBe(false);
    expect(ProjectFrontmatterSchema.safeParse({ ...validBase, order: 0 }).success).toBe(false);
    expect(
      ProjectFrontmatterSchema.safeParse({ ...validBase, theme: 'neon-cyberpunk' }).success,
    ).toBe(false);
    expect(
      ProjectFrontmatterSchema.safeParse({ ...validBase, accentColor: 'green' }).success,
    ).toBe(false);
  });

  it('rejects invalid cover path without leading slash (VR-010)', () => {
    expect(
      ProjectFrontmatterSchema.safeParse({ ...validBase, cover: 'relative/path.png' }).success,
    ).toBe(false);
  });
});

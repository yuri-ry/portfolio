import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getAdjacentProjects,
  getAllProjects,
  getProjectBySlug,
  scanAndValidateProjects,
} from '@/content/projects';

const tempDirs: string[] = [];

function createTempWorkspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yuzu-projects-test-'));
  tempDirs.push(dir);
  const contentRoot = path.join(dir, 'content', 'projects');
  const publicRoot = path.join(dir, 'public');
  fs.mkdirSync(contentRoot, { recursive: true });
  fs.mkdirSync(publicRoot, { recursive: true });
  return { dir, contentRoot, publicRoot };
}

function writeProjectMdx(
  contentRoot: string,
  dirName: string,
  frontmatter: Record<string, unknown>,
  body = '# 正文\n\n测试正文内容。',
) {
  const folder = path.join(contentRoot, dirName);
  fs.mkdirSync(folder, { recursive: true });
  const lines = Object.entries(frontmatter).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
  const mdx = `---\n${lines.join('\n')}\n---\n\n${body}\n`;
  fs.writeFileSync(path.join(folder, 'index.mdx'), mdx, 'utf8');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('projects loader and declarative extensibility (REQ-009)', () => {
  it('ignores hidden files like .DS_Store and auto-registers new project folders with zero code changes', () => {
    const { contentRoot, publicRoot } = createTempWorkspace();
    fs.writeFileSync(path.join(contentRoot, '.DS_Store'), 'junk', 'utf8');

    const base = {
      title: '示例项目',
      weight: 'M',
      order: 1,
      theme: 'blueprint-lab',
      accentColor: '#1D4ED8',
      category: '工程',
      tags: ['自动化'],
      summary: '这是一段符合最小字符长度要求的测试项目摘要。',
      outcome: '完成基础验证流程闭环。',
      period: '2026.07',
      role: '负责人',
      status: 'shipped',
    };

    writeProjectMdx(contentRoot, 'alpha-one', { ...base, slug: 'alpha-one', weight: 'L', order: 1 });
    writeProjectMdx(contentRoot, 'beta-two', { ...base, slug: 'beta-two', weight: 'S', order: 1 });

    expect(getAllProjects({ contentRoot, publicRoot })).toHaveLength(2);

    // 模拟新增作品：只放新目录与 index.mdx，不改任何源码
    writeProjectMdx(contentRoot, 'gamma-three', {
      ...base,
      slug: 'gamma-three',
      weight: 'M',
      order: 1,
    });

    const all = getAllProjects({ contentRoot, publicRoot });
    expect(all.map((p) => `${p.indexLabel}:${p.slug}`)).toEqual([
      '01:alpha-one',
      '02:gamma-three',
      '03:beta-two',
    ]);

    const detail = getProjectBySlug('gamma-three', { contentRoot, publicRoot });
    expect(detail?.body).toContain('测试正文内容');

    const adj = getAdjacentProjects('gamma-three', { contentRoot, publicRoot });
    expect(adj.prev?.slug).toBe('alpha-one');
    expect(adj.next?.slug).toBe('beta-two');
  });

  it('reports ERR_MISSING_INDEX_MDX, ERR_SLUG_MISMATCH, and ERR_MISSING_ASSET', () => {
    const { contentRoot, publicRoot } = createTempWorkspace();
    fs.mkdirSync(path.join(contentRoot, 'empty-folder'), { recursive: true });
    writeProjectMdx(contentRoot, 'folder-a', {
      slug: 'wrong-slug',
      title: '错位项目',
      weight: 'S',
      order: 1,
      theme: 'warm-paper',
      accentColor: '#B45309',
      category: '工具',
      tags: ['脚本'],
      summary: '这是一段超过十个字的测试摘要用于验证错误码。',
      outcome: '验证 slug 错位拦截。',
      period: '2026.07',
      role: '作者',
      status: 'prototype',
    });
    writeProjectMdx(contentRoot, 'missing-cover', {
      slug: 'missing-cover',
      title: '缺图项目',
      weight: 'S',
      order: 2,
      theme: 'warm-paper',
      accentColor: '#B45309',
      category: '工具',
      tags: ['脚本'],
      summary: '这是一段超过十个字的测试摘要用于验证缺图拦截。',
      outcome: '验证缺失静态资源拦截。',
      period: '2026.07',
      role: '作者',
      status: 'prototype',
      cover: '/projects/missing-cover/not-found.png',
    });

    const { issues } = scanAndValidateProjects({ contentRoot, publicRoot, checkAssets: true });
    const codes = issues.map((i) => i.code);
    expect(codes).toContain('ERR_MISSING_INDEX_MDX');
    expect(codes).toContain('ERR_SLUG_MISMATCH');
    expect(codes).toContain('ERR_MISSING_ASSET');
  });
});

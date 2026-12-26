import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { validateExportedRoutes } from '@/content/projects';

const tempDirs: string[] = [];
const ROOT = process.cwd();
const TSX_BIN = path.join(ROOT, 'node_modules', '.bin', 'tsx');
const SCRIPT_PATH = path.join(ROOT, 'scripts', 'validate-content.ts');

function createFixtureDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yuzu-gate-test-'));
  tempDirs.push(dir);
  const contentDir = path.join(dir, 'content', 'projects');
  const publicDir = path.join(dir, 'public');
  const outDir = path.join(dir, 'out');
  fs.mkdirSync(contentDir, { recursive: true });
  fs.mkdirSync(publicDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });
  return { dir, contentDir, publicDir, outDir };
}

function writeValidProject(contentDir: string, slug: string) {
  const folder = path.join(contentDir, slug);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(
    path.join(folder, 'index.mdx'),
    `---
slug: "${slug}"
title: "测试项目 ${slug}"
weight: "L"
order: 1
theme: "citrus-editorial"
accentColor: "#5B7A11"
category: "AI 系统"
tags: ["自动化"]
summary: "这是一段完整的测试项目摘要，用于验证零 Token 内容门禁。"
outcome: "门禁脚本可稳定放行合法作品并阻断违规输入。"
period: "2026.07"
role: "开发者"
status: "shipped"
---

测试正文。
`,
    'utf8',
  );
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('scripts/validate-content.ts zero-token gate (NFR-006)', () => {
  it('exits 0 when content and exported static routes are complete', () => {
    const { contentDir, publicDir, outDir } = createFixtureDir();
    writeValidProject(contentDir, 'demo-one');

    fs.writeFileSync(path.join(outDir, 'index.html'), '<html></html>', 'utf8');
    fs.writeFileSync(path.join(outDir, '404.html'), '<html></html>', 'utf8');
    fs.mkdirSync(path.join(outDir, 'projects', 'demo-one'), { recursive: true });
    fs.writeFileSync(path.join(outDir, 'projects', 'demo-one', 'index.html'), '<html></html>');

    const stdout = execFileSync(
      TSX_BIN,
      [
        SCRIPT_PATH,
        '--content-dir',
        contentDir,
        '--public-dir',
        publicDir,
        '--check-export',
        outDir,
      ],
      { encoding: 'utf8' },
    );

    expect(stdout).toContain('[OK]');
  });

  it('exits 1 with ERR_EXPORT_ROUTE_MISSING when exported project HTML is missing', () => {
    const { contentDir, publicDir, outDir } = createFixtureDir();
    writeValidProject(contentDir, 'demo-missing-route');
    fs.writeFileSync(path.join(outDir, 'index.html'), '<html></html>', 'utf8');
    fs.writeFileSync(path.join(outDir, '404.html'), '<html></html>', 'utf8');

    const issues = validateExportedRoutes(outDir, [{ slug: 'demo-missing-route' }]);
    expect(issues.some((i) => i.code === 'ERR_EXPORT_ROUTE_MISSING')).toBe(true);

    let failed = false;
    try {
      execFileSync(
        TSX_BIN,
        [
          SCRIPT_PATH,
          '--content-dir',
          contentDir,
          '--public-dir',
          publicDir,
          '--check-export',
          outDir,
        ],
        { encoding: 'utf8', stdio: 'pipe' },
      );
    } catch (err: unknown) {
      failed = true;
      const e = err as { status?: number; stderr?: string };
      expect(e.status).toBe(1);
      expect(e.stderr).toContain('ERR_EXPORT_ROUTE_MISSING');
    }
    expect(failed).toBe(true);
  });

  it('exits 1 with ERR_SCHEMA_INVALID on malformed project frontmatter', () => {
    const { contentDir, publicDir } = createFixtureDir();
    const folder = path.join(contentDir, 'broken-one');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(
      path.join(folder, 'index.mdx'),
      `---
slug: "broken-one"
title: "坏掉的卡片"
weight: "XXL"
theme: "unknown"
---
broken
`,
      'utf8',
    );

    let failed = false;
    try {
      execFileSync(
        TSX_BIN,
        [SCRIPT_PATH, '--content-dir', contentDir, '--public-dir', publicDir],
        { encoding: 'utf8', stdio: 'pipe' },
      );
    } catch (err: unknown) {
      failed = true;
      const e = err as { status?: number; stderr?: string };
      expect(e.status).toBe(1);
      expect(e.stderr).toContain('ERR_SCHEMA_INVALID');
    }
    expect(failed).toBe(true);
  });
});

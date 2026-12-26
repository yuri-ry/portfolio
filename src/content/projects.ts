import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import {
  ProjectFrontmatterSchema,
  type ProjectDetail,
  type ProjectMeta,
} from './schema';
import { sortProjects } from './layout';

export type ContentErrorCode =
  | 'ERR_MISSING_INDEX_MDX'
  | 'ERR_SCHEMA_INVALID'
  | 'ERR_SLUG_MISMATCH'
  | 'ERR_DUPLICATE_SLUG'
  | 'ERR_MISSING_ASSET'
  | 'ERR_EXPORT_ROUTE_MISSING';

export interface ContentValidationIssue {
  code: ContentErrorCode;
  file: string;
  field?: string;
  message: string;
}

export class ProjectValidationError extends Error {
  readonly issues: ContentValidationIssue[];

  constructor(issues: ContentValidationIssue[]) {
    super(
      issues
        .map((i) => `[${i.code}] ${i.file}${i.field ? ` -> ${i.field}` : ''}: ${i.message}`)
        .join('\n'),
    );
    this.name = 'ProjectValidationError';
    this.issues = issues;
  }
}

export const DEFAULT_PROJECTS_DIR = path.join(process.cwd(), 'content', 'projects');
export const DEFAULT_PUBLIC_DIR = path.join(process.cwd(), 'public');

export interface LoadProjectsOptions {
  contentRoot?: string;
  publicRoot?: string;
  checkAssets?: boolean;
}

/**
 * 扫描并校验全部作品目录，返回包含详细问题清单或合法有序项目数组。
 */
export function scanAndValidateProjects(options: LoadProjectsOptions = {}): {
  projects: ProjectDetail[];
  issues: ContentValidationIssue[];
} {
  const contentRoot = options.contentRoot ?? DEFAULT_PROJECTS_DIR;
  const publicRoot = options.publicRoot ?? DEFAULT_PUBLIC_DIR;
  const checkAssets = options.checkAssets ?? true;
  const issues: ContentValidationIssue[] = [];
  const rawDetails: Array<Omit<ProjectDetail, 'indexLabel'>> = [];

  if (!fs.existsSync(contentRoot)) {
    return { projects: [], issues };
  }

  const entries = fs.readdirSync(contentRoot, { withFileTypes: true });
  const seenSlugs = new Map<string, string>();

  for (const entry of entries) {
    // 跳过系统隐藏文件（如 .DS_Store）与顶层非目录文件
    if (entry.name.startsWith('.') || !entry.isDirectory()) {
      continue;
    }

    const dirName = entry.name;
    const mdxPath = path.join(contentRoot, dirName, 'index.mdx');
    const relLabel = path.join('content', 'projects', dirName, 'index.mdx');

    if (!fs.existsSync(mdxPath)) {
      issues.push({
        code: 'ERR_MISSING_INDEX_MDX',
        file: relLabel,
        message: `作品目录 "${dirName}" 缺少必填文件 index.mdx`,
      });
      continue;
    }

    const rawFile = fs.readFileSync(mdxPath, 'utf8');
    const parsed = matter(rawFile);
    const result = ProjectFrontmatterSchema.safeParse(parsed.data);

    if (!result.success) {
      for (const err of result.error.issues) {
        issues.push({
          code: 'ERR_SCHEMA_INVALID',
          file: relLabel,
          field: err.path.join('.') || 'frontmatter',
          message: err.message,
        });
      }
      continue;
    }

    const data = result.data;

    if (data.slug !== dirName) {
      issues.push({
        code: 'ERR_SLUG_MISMATCH',
        file: relLabel,
        field: 'slug',
        message: `Frontmatter slug ("${data.slug}") 与目录名 ("${dirName}") 不一致`,
      });
      continue;
    }

    if (seenSlugs.has(data.slug)) {
      issues.push({
        code: 'ERR_DUPLICATE_SLUG',
        file: relLabel,
        field: 'slug',
        message: `重复的 slug "${data.slug}"（已在 ${seenSlugs.get(data.slug)} 声明）`,
      });
      continue;
    }
    seenSlugs.set(data.slug, relLabel);

    if (checkAssets && data.cover) {
      const normalizedCover = data.cover.replace(/^\/+/, '');
      const coverFullPath = path.join(publicRoot, normalizedCover);
      if (!fs.existsSync(coverFullPath)) {
        issues.push({
          code: 'ERR_MISSING_ASSET',
          file: relLabel,
          field: 'cover',
          message: `声明的封面文件不存在：public/${normalizedCover}`,
        });
        continue;
      }
    }

    if (checkAssets && data.bubbleIcon) {
      const normalizedIcon = data.bubbleIcon.replace(/^\/+/, '');
      const iconFullPath = path.join(publicRoot, normalizedIcon);
      if (!fs.existsSync(iconFullPath)) {
        issues.push({
          code: 'ERR_MISSING_ASSET',
          file: relLabel,
          field: 'bubbleIcon',
          message: `声明的气泡图标不存在：public/${normalizedIcon}`,
        });
        continue;
      }
    }

    if (checkAssets && data.appUrl) {
      const normalizedApp = data.appUrl.replace(/^\/+/, '');
      const appFullPath = path.join(publicRoot, normalizedApp);
      const isDirWithIndex =
        fs.existsSync(appFullPath) &&
        fs.statSync(appFullPath).isDirectory() &&
        fs.existsSync(path.join(appFullPath, 'index.html'));
      if (!fs.existsSync(appFullPath) || (fs.statSync(appFullPath).isDirectory() && !isDirWithIndex)) {
        issues.push({
          code: 'ERR_MISSING_ASSET',
          file: relLabel,
          field: 'appUrl',
          message: `声明的独立作品网页不存在：public/${normalizedApp}`,
        });
        continue;
      }
    }

    rawDetails.push({
      ...data,
      body: parsed.content.trim(),
    });
  }

  const sorted = sortProjects(rawDetails).map((item, idx) => ({
    ...item,
    indexLabel: String(idx + 1).padStart(2, '0'),
  }));

  return { projects: sorted, issues };
}

export function getAllProjectDetails(options: LoadProjectsOptions = {}): ProjectDetail[] {
  const { projects, issues } = scanAndValidateProjects(options);
  if (issues.length > 0) {
    throw new ProjectValidationError(issues);
  }
  return projects;
}

export function getAllProjects(options: LoadProjectsOptions = {}): ProjectMeta[] {
  return getAllProjectDetails(options).map((detail) => {
    const { body, ...meta } = detail;
    void body;
    return meta;
  });
}

export function getProjectBySlug(
  slug: string,
  options: LoadProjectsOptions = {},
): ProjectDetail | null {
  const all = getAllProjectDetails(options);
  return all.find((p) => p.slug === slug) ?? null;
}

export function getAdjacentProjects(
  slug: string,
  options: LoadProjectsOptions = {},
): { prev: ProjectMeta | null; next: ProjectMeta | null } {
  const all = getAllProjects(options);
  const idx = all.findIndex((p) => p.slug === slug);
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx > 0 ? all[idx - 1]! : null,
    next: idx < all.length - 1 ? all[idx + 1]! : null,
  };
}

/**
 * 校验 Next.js 静态导出目录 out/ 中是否包含首页、404 与每个项目的静态 HTML 路由。
 */
export function validateExportedRoutes(
  outDir: string,
  projects: readonly Pick<ProjectMeta, 'slug'>[],
): ContentValidationIssue[] {
  const issues: ContentValidationIssue[] = [];
  const requiredFiles: Array<{ rel: string; desc: string }> = [
    { rel: 'index.html', desc: '首页静态导出文件' },
    { rel: '404.html', desc: '自定义 404 静态导出文件' },
    ...projects.map((p) => ({
      rel: path.join('projects', p.slug, 'index.html'),
      desc: `项目 ${p.slug} 静态详情页`,
    })),
  ];

  for (const req of requiredFiles) {
    const full = path.join(outDir, req.rel);
    if (!fs.existsSync(full)) {
      issues.push({
        code: 'ERR_EXPORT_ROUTE_MISSING',
        file: path.join(outDir, req.rel),
        message: `缺少静态导出产物：${req.desc}（${req.rel}）`,
      });
    }
  }
  return issues;
}

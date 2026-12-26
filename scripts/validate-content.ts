import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_PROJECTS_DIR,
  DEFAULT_PUBLIC_DIR,
  scanAndValidateProjects,
  validateExportedRoutes,
} from '../src/content/projects';
import { SUMMER_ASSET_SPECS } from '../src/lib/summerAssets';

function parseArgs(argv: string[]): {
  contentRoot: string;
  publicRoot: string;
  exportOutDir?: string;
} {
  let contentRoot = DEFAULT_PROJECTS_DIR;
  let publicRoot = DEFAULT_PUBLIC_DIR;
  let exportOutDir: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--content-dir' && argv[i + 1]) {
      contentRoot = path.resolve(argv[i + 1]!);
      i += 1;
    } else if (arg === '--public-dir' && argv[i + 1]) {
      publicRoot = path.resolve(argv[i + 1]!);
      i += 1;
    } else if (arg === '--check-export' && argv[i + 1]) {
      exportOutDir = path.resolve(argv[i + 1]!);
      i += 1;
    }
  }

  return { contentRoot, publicRoot, exportOutDir };
}

function main() {
  const started = Date.now();
  const { contentRoot, publicRoot, exportOutDir } = parseArgs(process.argv.slice(2));

  const { projects, issues } = scanAndValidateProjects({
    contentRoot,
    publicRoot,
    checkAssets: true,
  });

  const allIssues = [...issues];

  // Validate required V11 summer-dive layered assets when checking the repo's own public dir
  if (publicRoot === DEFAULT_PUBLIC_DIR) {
    for (const spec of SUMMER_ASSET_SPECS) {
      if (!spec.required) continue;
      const rel = spec.relativePath.replace(/^\/+/, '');
      const full = path.join(publicRoot, rel);
      if (!fs.existsSync(full)) {
        allIssues.push({
          code: 'ERR_MISSING_ASSET',
          file: `public/${rel}`,
          message: `缺少 V11 必需分层素材：${spec.description}`,
        });
      }
    }
  }

  if (exportOutDir) {
    allIssues.push(...validateExportedRoutes(exportOutDir, projects));
    if (publicRoot === DEFAULT_PUBLIC_DIR) {
      for (const spec of SUMMER_ASSET_SPECS) {
        if (!spec.required) continue;
        const rel = spec.relativePath.replace(/^\/+/, '');
        const exported = path.join(exportOutDir, rel);
        if (!fs.existsSync(exported)) {
          allIssues.push({
            code: 'ERR_EXPORT_ROUTE_MISSING',
            file: path.join(exportOutDir, rel),
            message: `静态导出目录缺少 V11 分层素材：${rel}`,
          });
        }
      }
    }
  }

  if (allIssues.length > 0) {
    for (const issue of allIssues) {
      console.error(
        `[FAIL] [${issue.code}] ${issue.file}${issue.field ? ` -> ${issue.field}` : ''}: ${issue.message}`,
      );
    }
    console.error(`\n内容门禁失败：共发现 ${allIssues.length} 处契约违规。`);
    process.exit(1);
  }

  const elapsed = Date.now() - started;
  console.log(
    `[OK] 内容契约门禁通过：已校验 ${projects.length} 个作品` +
      (exportOutDir ? ` + 导出产物目录 (${path.basename(exportOutDir)})` : '') +
      `，耗时 ${elapsed}ms。`,
  );
}

main();

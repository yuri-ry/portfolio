/**
 * 规范化静态部署子路径（如 NEXT_PUBLIC_BASE_PATH="/portfolio/" -> "/portfolio"）。
 * 根路径或空白值统一返回 ""，防止出现 "//portfolio//..." 坏链。
 */
export function normalizeBasePath(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '/') return '';
  const collapsed = trimmed.replace(/\/+/g, '/').replace(/\/+$/, '');
  if (!collapsed || collapsed === '/') return '';
  return collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
}

/**
 * 为 public 静态资产或原生 <a> 链接拼接 basePath（Next.js <Link> 会自动处理 basePath，
 * 但原生静态文件如 /resume.pdf、<img> 与外置资源路径需要统一走此工具）。
 */
export function withBasePath(
  assetPath: string,
  rawBasePath: string | undefined = process.env.NEXT_PUBLIC_BASE_PATH,
): string {
  if (/^(https?:|mailto:|tel:|#)/i.test(assetPath)) {
    return assetPath;
  }
  const base = normalizeBasePath(rawBasePath);
  const normalizedAsset = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  if (!base) return normalizedAsset;
  if (normalizedAsset === base || normalizedAsset.startsWith(`${base}/`)) {
    return normalizedAsset;
  }
  return `${base}${normalizedAsset}`;
}

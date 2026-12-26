import type { MetadataRoute } from 'next';
import { normalizeBasePath } from '@/lib/basePath';
import { siteConfig } from '@/lib/siteConfig';

export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  const base = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);
  return {
    rules: {
      userAgent: '*',
      allow: '/',
    },
    sitemap: `${siteConfig.siteUrl}${base}/sitemap.xml`,
  };
}

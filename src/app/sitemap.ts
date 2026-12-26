import type { MetadataRoute } from 'next';
import { getAllProjects } from '@/content/projects';
import { normalizeBasePath } from '@/lib/basePath';
import { siteConfig } from '@/lib/siteConfig';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);
  const origin = `${siteConfig.siteUrl}${base}`;
  const projects = getAllProjects();

  return [
    {
      url: `${origin}/`,
      changeFrequency: 'monthly',
      priority: 1,
    },
    ...projects.map((p) => ({
      url: `${origin}/projects/${p.slug}/`,
      changeFrequency: 'monthly' as const,
      priority: p.weight === 'L' ? 0.9 : 0.75,
    })),
  ];
}

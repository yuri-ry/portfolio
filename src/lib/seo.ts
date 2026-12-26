import type { ProjectMeta } from '@/content/schema';
import { normalizeBasePath } from './basePath';
import { siteConfig } from './siteConfig';

export function getCanonicalBaseUrl(rawBasePath = process.env.NEXT_PUBLIC_BASE_PATH): string {
  const base = normalizeBasePath(rawBasePath);
  return `${siteConfig.siteUrl.replace(/\/+$/, '')}${base}`;
}

export function buildCanonicalUrl(
  routePath: string,
  rawBasePath = process.env.NEXT_PUBLIC_BASE_PATH,
): string {
  const base = getCanonicalBaseUrl(rawBasePath);
  const normalized = routePath.startsWith('/') ? routePath : `/${routePath}`;
  if (normalized === '/') return `${base}/`;
  return `${base}${normalized.endsWith('/') ? normalized : `${normalized}/`}`;
}

export function buildAssetAbsoluteUrl(
  assetPath: string,
  rawBasePath = process.env.NEXT_PUBLIC_BASE_PATH,
): string {
  const base = getCanonicalBaseUrl(rawBasePath);
  const clean = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  return `${base}${clean}`;
}

export function buildHomeJsonLd(
  projects: readonly ProjectMeta[],
  rawBasePath = process.env.NEXT_PUBLIC_BASE_PATH,
) {
  const homeUrl = buildCanonicalUrl('/', rawBasePath);
  const personId = `${homeUrl}#person`;
  const websiteId = `${homeUrl}#website`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Person',
        '@id': personId,
        name: siteConfig.realName,
        alternateName: siteConfig.brandName,
        url: homeUrl,
        description: siteConfig.about.bio,
        jobTitle: siteConfig.about.roleLine,
        knowsAbout: [...siteConfig.about.capabilities],
        sameAs: [siteConfig.about.githubUrl],
      },
      {
        '@type': 'WebSite',
        '@id': websiteId,
        name: siteConfig.siteTitle,
        url: homeUrl,
        description: siteConfig.siteDescription,
        inLanguage: 'zh-CN',
        author: { '@id': personId },
      },
      {
        '@type': 'ItemList',
        name: `${siteConfig.brandName}代表作品`,
        itemListElement: projects.map((project, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: project.title,
          url: buildCanonicalUrl(`/projects/${project.slug}`, rawBasePath),
        })),
      },
    ],
  };
}

export function buildProjectJsonLd(
  project: ProjectMeta,
  rawBasePath = process.env.NEXT_PUBLIC_BASE_PATH,
) {
  const homeUrl = buildCanonicalUrl('/', rawBasePath);
  const projectUrl = buildCanonicalUrl(`/projects/${project.slug}`, rawBasePath);
  const imageUrl = buildAssetAbsoluteUrl(project.cover || '/art/og-cover.jpg', rawBasePath);

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'CreativeWork',
      '@id': `${projectUrl}#work`,
      name: project.title,
      headline: project.subtitle ? `${project.title} — ${project.subtitle}` : project.title,
      description: project.summary,
      url: projectUrl,
      image: imageUrl,
      inLanguage: 'zh-CN',
      keywords: project.tags.join(', '),
      author: {
        '@id': `${homeUrl}#person`,
        '@type': 'Person',
        name: siteConfig.realName,
        alternateName: siteConfig.brandName,
        url: homeUrl,
      },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: '首页',
          item: homeUrl,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: '作品展厅',
          item: `${homeUrl}#gallery`,
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: project.title,
          item: projectUrl,
        },
      ],
    },
  ];

  if (project.video && (project.video.mp4Url || project.video.webmUrl)) {
    const contentUrl = buildAssetAbsoluteUrl(
      (project.video.mp4Url || project.video.webmUrl)!,
      rawBasePath,
    );
    graph.push({
      '@type': 'VideoObject',
      '@id': `${projectUrl}#video`,
      name: project.video.name,
      description: project.video.description,
      thumbnailUrl: [buildAssetAbsoluteUrl(project.video.thumbnailUrl, rawBasePath)],
      uploadDate: project.video.uploadDate,
      duration: project.video.duration,
      contentUrl,
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

import { describe, expect, it } from 'vitest';
import { getAllProjects } from '@/content/projects';
import { buildCanonicalUrl, buildHomeJsonLd, buildProjectJsonLd } from '@/lib/seo';

describe('Technical SEO & JSON-LD entity graph contracts', () => {
  it('builds canonical URLs cleanly with and without GitHub Pages basePath', () => {
    expect(buildCanonicalUrl('/', '')).toBe('https://gry050820-ctrl.github.io/');
    expect(buildCanonicalUrl('/', '/portfolio')).toBe('https://gry050820-ctrl.github.io/portfolio/');
    expect(buildCanonicalUrl('/projects/personal-context-os', '/portfolio')).toBe(
      'https://gry050820-ctrl.github.io/portfolio/projects/personal-context-os/',
    );
  });

  it('emits grounded Person + WebSite + ItemList JSON-LD for home page', () => {
    const projects = getAllProjects();
    const ld = buildHomeJsonLd(projects, '/portfolio');
    expect(ld['@context']).toBe('https://schema.org');
    expect(ld['@graph']).toHaveLength(3);
    const person = ld['@graph'][0] as Record<string, unknown>;
    const itemList = ld['@graph'][2] as { itemListElement: Array<{ url: string }> };
    expect(person['@type']).toBe('Person');
    expect(person.name).toBe('葛仁佑');
    expect(itemList.itemListElement).toHaveLength(projects.length);
    expect(JSON.stringify(ld)).not.toContain('/Users/a1');
  });

  it('emits CreativeWork + BreadcrumbList (+ VideoObject only when a real media URL exists)', () => {
    const projects = getAllProjects();
    for (const p of projects) {
      const ld = buildProjectJsonLd(p, '/portfolio');
      const hasMedia = Boolean(p.video && (p.video.mp4Url || p.video.webmUrl));
      expect(ld['@graph']).toHaveLength(hasMedia ? 3 : 2);
      const work = ld['@graph'][0] as Record<string, unknown>;
      const author = work.author as Record<string, unknown>;
      const crumbs = ld['@graph'][1] as { itemListElement: Array<{ position: number }> };
      expect(work['@type']).toBe('CreativeWork');
      expect(work.name).toBe(p.title);
      expect(author['@id']).toBe('https://gry050820-ctrl.github.io/portfolio/#person');
      expect(crumbs.itemListElement).toHaveLength(3);
    }

    const withClip = buildProjectJsonLd(
      {
        ...projects[0]!,
        video: {
          name: 'Showreel',
          description: 'Code-driven 15s commercial motion showreel',
          thumbnailUrl: '/art/proj-video-pipeline.jpg',
          uploadDate: '2026-12-26',
          duration: 'PT15S',
          mp4Url: '/media/showreel.mp4',
        },
      },
      '/portfolio',
    );
    expect(withClip['@graph']).toHaveLength(3);
    const video = withClip['@graph'][2] as Record<string, unknown>;
    expect(video['@type']).toBe('VideoObject');
    expect(video.contentUrl).toBe('https://gry050820-ctrl.github.io/portfolio/media/showreel.mp4');
  });
});

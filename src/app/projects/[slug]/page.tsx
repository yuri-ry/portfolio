import type { Metadata } from 'next';
import React from 'react';
import { notFound } from 'next/navigation';
import { MDXRemote } from 'next-mdx-remote/rsc';
import {
  getAdjacentProjects,
  getAllProjects,
  getProjectBySlug,
} from '@/content/projects';
import { buildAssetAbsoluteUrl, buildCanonicalUrl, buildProjectJsonLd } from '@/lib/seo';
import { ProjectThemeScope } from '@/components/project/ProjectThemeScope';
import { ProjectShell } from '@/components/project/ProjectShell';
import { mdxComponents } from '@/components/project/MdxBlocks';
import { CUSTOM_EXPERIENCES } from '@/experiences/registry';
import { StandaloneAppExperience } from '@/experiences/StandaloneAppExperience';
import '@/components/project/project.css';

export const dynamicParams = false;

export function generateStaticParams() {
  return getAllProjects().map((project) => ({ slug: project.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const project = getProjectBySlug(slug);
  if (!project) {
    return { title: '作品未找到' };
  }

  const canonical = buildCanonicalUrl(`/projects/${project.slug}`);
  const ogImage = buildAssetAbsoluteUrl(project.cover || '/art/og-cover.jpg');

  return {
    title: project.title,
    description: project.summary,
    keywords: project.tags,
    alternates: {
      canonical,
    },
    openGraph: {
      title: `${project.title} · 柚子作品集`,
      description: project.summary,
      url: canonical,
      type: 'article',
      images: [{ url: ogImage, alt: project.title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${project.title} · 柚子作品集`,
      description: project.summary,
      images: [ogImage],
    },
  };
}

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const project = getProjectBySlug(slug);
  if (!project) {
    notFound();
  }

  const allProjects = getAllProjects();
  const { prev, next } = getAdjacentProjects(slug);
  const jsonLd = buildProjectJsonLd(project);
  const CustomExperience =
    project.experience === 'custom' ? CUSTOM_EXPERIENCES[project.slug] : undefined;

  return (
    <ProjectThemeScope theme={project.theme} accentColor={project.accentColor}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {CustomExperience ? (
        <CustomExperience project={project} prev={prev} next={next} />
      ) : project.experience === 'standalone-html' && project.appUrl ? (
        <StandaloneAppExperience project={project} prev={prev} next={next} />
      ) : (
        <ProjectShell
          project={project}
          totalCount={allProjects.length}
          prev={prev}
          next={next}
        >
          <MDXRemote source={project.body} components={mdxComponents} />
        </ProjectShell>
      )}
    </ProjectThemeScope>
  );
}

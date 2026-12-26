import type { Metadata, Viewport } from 'next';
import React from 'react';
import { siteConfig } from '@/lib/siteConfig';
import { buildAssetAbsoluteUrl, buildCanonicalUrl, getCanonicalBaseUrl } from '@/lib/seo';
import { ShellProvider } from '@/components/shell/ShellProvider';
import { SmoothScrollProvider } from '@/components/shell/SmoothScrollProvider';
import { TransitionProvider } from '@/components/shell/TransitionProvider';
import { UnifiedNavbar } from '@/components/shell/UnifiedNavbar';
import { BurstTransitionOverlay } from '@/components/shell/BurstTransitionOverlay';
import { AboutDrawer } from '@/components/shell/AboutDrawer';
import { getAllProjects } from '@/content/projects';
import '@/styles/globals.css';
import '@/components/project/project.css';

const ogImageUrl = buildAssetAbsoluteUrl('/art/og-cover.jpg');

export const metadata: Metadata = {
  metadataBase: new URL(`${getCanonicalBaseUrl()}/`),
  title: {
    default: siteConfig.siteTitle,
    template: `%s · ${siteConfig.brandName}`,
  },
  description: siteConfig.siteDescription,
  authors: [{ name: siteConfig.realName, url: siteConfig.about.githubUrl }],
  creator: siteConfig.realName,
  alternates: {
    canonical: buildCanonicalUrl('/'),
  },
  openGraph: {
    title: siteConfig.siteTitle,
    description: siteConfig.siteDescription,
    url: buildCanonicalUrl('/'),
    type: 'website',
    locale: 'zh_CN',
    siteName: `${siteConfig.brandName} · ${siteConfig.realName}`,
    images: [
      {
        url: ogImageUrl,
        width: 1200,
        height: 630,
        alt: siteConfig.siteTitle,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: siteConfig.siteTitle,
    description: siteConfig.siteDescription,
    images: [ogImageUrl],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0d6ea8',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:rounded-full focus:bg-[#fff7d4] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-[#0c3c60] focus:shadow-lg"
        >
          跳至主要内容
        </a>
        <ShellProvider>
          <SmoothScrollProvider>
            <TransitionProvider>
              <UnifiedNavbar
                projects={getAllProjects().map(
                  ({ slug, title, theme, accentColor, indexLabel }) => ({
                    slug,
                    title,
                    theme,
                    accentColor,
                    indexLabel,
                  }),
                )}
              />
              <main id="main-content">{children}</main>
              <AboutDrawer />
              <BurstTransitionOverlay />
            </TransitionProvider>
          </SmoothScrollProvider>
        </ShellProvider>
      </body>
    </html>
  );
}

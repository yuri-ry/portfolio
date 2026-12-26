import React from 'react';
import { getAllProjects } from '@/content/projects';
import { buildHomeJsonLd } from '@/lib/seo';
import { CorridorStage } from '@/components/corridor/CorridorStage';
import { DiveBridgeProvider } from '@/components/corridor/DiveBridgeContext';
import { BentoGallery } from '@/components/gallery/BentoGallery';

export default function HomePage() {
  const projects = getAllProjects();
  const jsonLd = buildHomeJsonLd(projects);

  return (
    <DiveBridgeProvider>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div
        className="yuzu-grain relative w-full"
        style={{
          // 统一深水区澄澈海洋蓝，与 WebGL 水下终态 #0d6ea8 100% 无缝衔接，彻底消除蓝→绿割裂与分层横线
          background:
            'linear-gradient(180deg, var(--dive-gallery-bg, #0d6ea8) 0%, #0d6ea8 88%, #0a588c 96%, #084876 100%)',
        }}
      >
        <CorridorStage />
        <BentoGallery projects={projects} />
      </div>
    </DiveBridgeProvider>
  );
}

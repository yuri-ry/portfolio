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
          // 保持清澈明亮的盛夏阳光海底色调（与入眼后丁达尔海底 1:1 衔接，永不暗沉）
          background:
            'linear-gradient(180deg, #2cb4dc 0%, #178dc9 36%, #1175b5 72%, #0c5d97 100%)',
        }}
      >
        <CorridorStage />
        <BentoGallery projects={projects} />
      </div>
    </DiveBridgeProvider>
  );
}

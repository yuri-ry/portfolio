import type React from 'react';
import type { ExperienceProps } from './ExperienceFooterNav';
import GlobalGeoGrowthExperience from './global-geo-growth';
import PersonalContextOsExperience from './personal-context-os';
import AiVideoPipelineExperience from './ai-video-pipeline';
import CitationDeskExperience from './citation-desk';
import AiUsbInstallerExperience from './ai-usb-installer';
import LocalAiSupportDeskExperience from './local-ai-support-desk';

export type ExperienceComponent = React.ComponentType<ExperienceProps>;

export const CUSTOM_EXPERIENCES: Record<string, ExperienceComponent> = {
  'global-geo-growth': GlobalGeoGrowthExperience,
  'citation-desk': CitationDeskExperience,
  'personal-context-os': PersonalContextOsExperience,
  'ai-video-pipeline': AiVideoPipelineExperience,
  'ai-usb-installer': AiUsbInstallerExperience,
  'local-ai-support-desk': LocalAiSupportDeskExperience,
};

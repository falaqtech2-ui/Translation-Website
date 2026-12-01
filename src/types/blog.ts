export type BlogCategory =
  | 'البدء والأساسيات'
  | 'التحكم والمشغل'
  | 'التحرير والجودة'
  | 'الدبلجة والتصدير والحفظ';

export type BlogMockupId =
  | 'topbar-tour'
  | 'translation-modes'
  | 'player-and-vad'
  | 'api-key-flow'
  | 'subtitle-customizer'
  | 'transcript-editor-qc'
  | 'dubbing-and-export'
  | 'storage-and-sync';

export type StudioActionTarget =
  | 'player'
  | 'dialect'
  | 'style'
  | 'gemini'
  | 'dubbing'
  | 'database';

export type BlogPostStatus = 'published' | 'draft';

export interface BlogStepItem {
  title: string;
  action: string;
  result: string;
}

export interface BlogTableData {
  caption: string;
  headers: string[];
  rows: string[][];
}

export interface BlogSection {
  id: string;
  heading: string;
  whereToClick?: string;
  paragraphs: string[];
  steps?: BlogStepItem[];
  mockupId?: BlogMockupId;
  table?: BlogTableData;
  tip?: string;
  warning?: string;
}

export interface BlogTroubleshootingItem {
  question: string;
  answer: string;
}

export interface BlogPost {
  slug: string;
  order: number;
  title: string;
  excerpt: string;
  category: BlogCategory;
  readingMinutes: number;
  updatedAtLabel: string;
  whereToFind: string;
  heroSummary: string;
  whatYouWillLearn: string[];
  sections: BlogSection[];
  troubleshooting: BlogTroubleshootingItem[];
  studioTargetTab: StudioActionTarget;
  studioActionLabel: string;
  status: BlogPostStatus;
  isBuiltIn?: boolean;
  hasCloudOverride?: boolean;
}

export const BLOG_CATEGORIES: BlogCategory[] = [
  'البدء والأساسيات',
  'التحكم والمشغل',
  'التحرير والجودة',
  'الدبلجة والتصدير والحفظ',
];

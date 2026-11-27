export type Scope = 'admin' | 'database' | 'collection';
export type Access = 'read' | 'write';
export interface Database {
  id: string;
  name: string;
  description: string;
  createdAt: string;
}
export interface Collection {
  id: string;
  databaseId: string;
  name: string;
  description: string;
  createdAt: string;
}
export interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  scope: Scope;
  resourceId: string | null;
  access: Access;
  createdAt: string;
  lastUsedAt: string | null;
}
export const featureNames = [
  'name',
  'skinTone',
  'hairColor',
  'hairStyle',
  'eyeColor',
  'eyeStyle',
  'eyeSize',
  'eyeMakeup',
  'eyebrowColor',
  'eyebrowStyle',
  'eyewear',
  'accessories',
  'neckwear',
  'shirtColor',
  'facialHair',
  'expression',
  'ageRange',
  'genderPresentation',
  'background',
  'additionalDetails',
] as const;
export type FeatureName = (typeof featureNames)[number];
export type MemojiFeatures = Partial<Record<FeatureName, string>>;
export interface Memoji {
  id: string;
  collectionId: string;
  name: string;
  features: MemojiFeatures;
  resolvedFeatures: MemojiFeatures;
  imageUrl: string | null;
  status: 'generating' | 'ready' | 'failed';
  error: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}
export interface WorkspaceState {
  databases: Database[];
  collections: Collection[];
  memojis: Memoji[];
  keys: ApiKey[];
  settings: {
    hasOpenAIKey: boolean;
    hasJevKey: boolean;
    keyHint: string | null;
  };
}
export interface GeneratedMemoji {
  image: Buffer;
  resolvedFeatures: MemojiFeatures;
}

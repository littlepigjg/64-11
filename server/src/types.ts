export type RegistryType = 'npm' | 'pypi';

export type PackageSource = 'cache' | 'private' | 'upstream';

export interface PackageInfo {
  name: string;
  registry: RegistryType;
  source: PackageSource;
  versions: PackageVersion[];
  latestVersion: string;
  description?: string;
  author?: string;
  license?: string;
  keywords?: string[];
  readme?: string;
  scope?: string;
  createdAt: number;
  updatedAt: number;
  totalSize: number;
  downloadCount: number;
}

export interface SearchablePackage {
  name: string;
  registry: RegistryType;
  source: PackageSource;
  scope?: string;
  description?: string;
  author?: string;
  license?: string;
  keywords?: string[];
  readme?: string;
  latestVersion: string;
  createdAt: number;
  updatedAt: number;
  totalSize: number;
  downloadCount: number;
  versionCount: number;
}

export interface SearchHistoryEntry {
  query: string;
  timestamp: number;
}

export interface PopularSearchEntry {
  query: string;
  count: number;
  lastUsed: number;
}

export interface SearchFacetValue {
  value: string;
  count: number;
}

export interface SearchFacets {
  authors: SearchFacetValue[];
  licenses: SearchFacetValue[];
  keywords: SearchFacetValue[];
}

export interface SearchQuery {
  q?: string;
  author?: string;
  license?: string;
  keywords?: string[];
  registry?: RegistryType;
  source?: PackageSource;
  sortBy?: 'relevance' | 'name' | 'updatedAt' | 'size' | 'downloads';
  sortOrder?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

export interface SearchResult {
  packages: PackageInfo[];
  total: number;
  facets: SearchFacets;
  query: string;
}

export interface PackageVersion {
  version: string;
  size: number;
  filePath: string;
  sha1?: string;
  publishedAt: number;
  downloadCount: number;
}

export interface CacheStats {
  totalPackages: number;
  totalVersions: number;
  totalSize: number;
  npmPackages: number;
  pypiPackages: number;
  privatePackages: number;
  cachePackages: number;
  maxSize: number;
  usagePercent: number;
}

export interface StorageTrend {
  date: string;
  size: number;
  packages: number;
}

export interface CachePolicy {
  maxSizeGB: number;
  maxAgeDays: number;
  autoClean: boolean;
}

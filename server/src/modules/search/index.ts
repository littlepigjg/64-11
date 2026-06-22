import { Router, Request, Response } from 'express';
import { getMetadataIndex } from '../metadata';
import type {
  PackageInfo,
  SearchablePackage,
  SearchQuery,
  SearchResult,
  SearchFacets,
  SearchFacetValue,
  RegistryType,
  PackageSource,
} from '../../types';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'is', 'are',
  'be', 'by', 'with', 'as', 'at', 'this', 'that', 'it', 'from', 'your', 'you',
  'we', 'our', 'use', 'using', 'used', 'can', 'will', 'if', 'then', 'so', 'do',
  'does', 'not', 'no', 'npm', 'pip', 'pypi', 'package', 'module', 'library',
  'js', 'ts', 'and', 'but', 'or',
]);

const CJK_STOP_CHARS = new Set([
  '的', '了', '是', '在', '和', '与', '及', '或', '等', '为', '之', '其', '也',
  '都', '而', '且', '可', '以', '于', '把', '被', '让', '给',
]);

function tokenize(text: string): string[] {
  if (!text) return [];
  const lower = text.toLowerCase();
  const tokens: string[] = [];
  const re = /[a-z0-9]+|[\u4e00-\u9fff]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(lower)) !== null) {
    const t = m[0];
    if (/^[a-z0-9]+$/.test(t)) {
      if (t.length < 2) continue;
      if (STOP_WORDS.has(t)) continue;
      tokens.push(t);
    } else {
      if (CJK_STOP_CHARS.has(t)) continue;
      tokens.push(t);
    }
  }
  return tokens;
}

function buildFreqMap(arr: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of arr) m.set(t, (m.get(t) || 0) + 1);
  return m;
}

interface IndexedPackage {
  pkg: SearchablePackage;
  name: Map<string, number>;
  keywords: Map<string, number>;
  description: Map<string, number>;
  readme: Map<string, number>;
  author: Map<string, number>;
  nameLower: string;
}

const FIELD_WEIGHTS = {
  name: 6,
  keywords: 5,
  description: 3,
  author: 2,
  readme: 1,
};

class SearchEngine {
  private indexSignature = '';
  private indexed: IndexedPackage[] = [];
  private df = new Map<string, number>();
  private totalDocs = 0;

  private ensureIndex(): void {
    const metadata = getMetadataIndex();
    const sig = metadata.getSearchIndexSignature();
    if (sig === this.indexSignature) return;
    this.indexSignature = sig;
    const packages = metadata.getSearchablePackages();
    this.totalDocs = packages.length;
    this.df = new Map();
    this.indexed = packages.map((pkg) => this.buildIndexed(pkg));
  }

  private buildIndexed(pkg: SearchablePackage): IndexedPackage {
    const tokens = {
      name: buildFreqMap(tokenize(pkg.name)),
      keywords: buildFreqMap(tokenize((pkg.keywords || []).join(' '))),
      description: buildFreqMap(tokenize(pkg.description || '')),
      readme: buildFreqMap(tokenize(pkg.readme || '')),
      author: buildFreqMap(tokenize(pkg.author || '')),
    };

    const seen = new Set<string>();
    for (const m of Object.values(tokens)) {
      for (const k of m.keys()) seen.add(k);
    }
    for (const t of seen) this.df.set(t, (this.df.get(t) || 0) + 1);

    return {
      pkg,
      name: tokens.name,
      keywords: tokens.keywords,
      description: tokens.description,
      readme: tokens.readme,
      author: tokens.author,
      nameLower: pkg.name.toLowerCase(),
    };
  }

  private idf(term: string): number {
    const df = this.df.get(term) || 0;
    return Math.log(1 + this.totalDocs / (1 + df));
  }

  private scorePackage(ip: IndexedPackage, queryTerms: string[]): number {
    let score = 0;
    for (const term of queryTerms) {
      const idf = this.idf(term);
      score += idf * (
        (ip.name.get(term) || 0) * FIELD_WEIGHTS.name +
        (ip.keywords.get(term) || 0) * FIELD_WEIGHTS.keywords +
        (ip.description.get(term) || 0) * FIELD_WEIGHTS.description +
        (ip.author.get(term) || 0) * FIELD_WEIGHTS.author +
        (ip.readme.get(term) || 0) * FIELD_WEIGHTS.readme
      );
    }
    return score;
  }

  search(query: SearchQuery): SearchResult {
    this.ensureIndex();
    const metadata = getMetadataIndex();

    const q = (query.q || '').trim();
    const queryTerms = tokenize(q);
    const qLower = q.toLowerCase();
    const authorFilter = (query.author || '').trim().toLowerCase();
    const licenseFilter = (query.license || '').trim().toLowerCase();
    const keywordFilter = (query.keywords || []).map((k) => k.toLowerCase()).filter(Boolean);

    let candidates = this.indexed;

    if (query.registry) {
      candidates = candidates.filter((ip) => ip.pkg.registry === query.registry);
    }
    if (query.source) {
      candidates = candidates.filter((ip) => ip.pkg.source === query.source);
    }
    if (authorFilter) {
      candidates = candidates.filter((ip) =>
        (ip.pkg.author || '').toLowerCase().includes(authorFilter)
      );
    }
    if (licenseFilter) {
      candidates = candidates.filter((ip) =>
        (ip.pkg.license || '').toLowerCase() === licenseFilter
      );
    }
    if (keywordFilter.length) {
      candidates = candidates.filter((ip) => {
        const kws = (ip.pkg.keywords || []).map((k) => k.toLowerCase());
        return keywordFilter.some((k) => kws.includes(k));
      });
    }
    if (q) {
      candidates = candidates.filter((ip) =>
        queryTerms.some((term) =>
          ip.name.has(term) ||
          ip.keywords.has(term) ||
          ip.description.has(term) ||
          ip.readme.has(term) ||
          ip.author.has(term)
        )
      );
    }

    const facets = this.computeFacets(candidates);

    const hasText = queryTerms.length > 0;
    const sortBy = query.sortBy || (hasText ? 'relevance' : 'updatedAt');
    const order = query.sortOrder === 'asc' ? 1 : -1;

    const scored = candidates.map((ip) => {
      let relevance = 0;
      if (hasText) {
        relevance = this.scorePackage(ip, queryTerms);
        if (ip.nameLower === qLower) relevance += 1000;
        else if (ip.nameLower.startsWith(qLower)) relevance += 500;
        else if (ip.nameLower.includes(qLower)) relevance += 200;
      }
      return { ip, relevance };
    });

    scored.sort((a, b) => {
      switch (sortBy) {
        case 'relevance': {
          const diff = (a.relevance - b.relevance) * order;
          if (Math.abs(diff) > 1e-9) return diff;
          return b.ip.pkg.downloadCount - a.ip.pkg.downloadCount;
        }
        case 'name':
          return a.ip.pkg.name.localeCompare(b.ip.pkg.name) * order;
        case 'updatedAt':
          return (a.ip.pkg.updatedAt - b.ip.pkg.updatedAt) * order;
        case 'size':
          return (a.ip.pkg.totalSize - b.ip.pkg.totalSize) * order;
        case 'downloads':
          return (a.ip.pkg.downloadCount - b.ip.pkg.downloadCount) * order;
        default:
          return 0;
      }
    });

    const total = scored.length;
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const page = scored.slice(offset, offset + limit);

    const packages: PackageInfo[] = [];
    for (const s of page) {
      const full = metadata.getPackage(s.ip.pkg.name, s.ip.pkg.registry);
      if (full) {
        full.readme = undefined;
        packages.push(full);
      }
    }

    return { packages, total, facets, query: q };
  }

  private computeFacets(candidates: IndexedPackage[]): SearchFacets {
    const authorMap = new Map<string, { display: string; count: number }>();
    const licenseMap = new Map<string, { display: string; count: number }>();
    const keywordMap = new Map<string, { display: string; count: number }>();

    const bump = (map: Map<string, { display: string; count: number }>, raw: string) => {
      const display = raw.trim();
      if (!display) return;
      const key = display.toLowerCase();
      const e = map.get(key);
      if (e) e.count++;
      else map.set(key, { display, count: 1 });
    };

    for (const ip of candidates) {
      if (ip.pkg.author) bump(authorMap, ip.pkg.author);
      if (ip.pkg.license) bump(licenseMap, ip.pkg.license);
      if (ip.pkg.keywords) {
        for (const k of ip.pkg.keywords) bump(keywordMap, k);
      }
    }

    const toValues = (
      map: Map<string, { display: string; count: number }>,
      n: number
    ): SearchFacetValue[] =>
      Array.from(map.entries())
        .map(([, v]) => ({ value: v.display, count: v.count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
        .slice(0, n);

    return {
      authors: toValues(authorMap, 10),
      licenses: toValues(licenseMap, 12),
      keywords: toValues(keywordMap, 20),
    };
  }
}

let engineInstance: SearchEngine | null = null;

export function getSearchEngine(): SearchEngine {
  if (!engineInstance) {
    engineInstance = new SearchEngine();
  }
  return engineInstance;
}

function parseSearchParams(req: Request): SearchQuery {
  const get = (k: string): string | undefined =>
    typeof req.query[k] === 'string' ? (req.query[k] as string) : undefined;

  const keywordsRaw = get('keywords');
  const keywords = keywordsRaw
    ? keywordsRaw.split(',').map((s) => s.trim()).filter(Boolean)
    : undefined;

  const limit = get('limit') ? parseInt(get('limit') as string, 10) : undefined;
  const offset = get('offset') ? parseInt(get('offset') as string, 10) : undefined;

  return {
    q: get('q'),
    author: get('author'),
    license: get('license'),
    keywords,
    registry: get('registry') as RegistryType | undefined,
    source: get('source') as PackageSource | undefined,
    sortBy: get('sortBy') as SearchQuery['sortBy'] | undefined,
    sortOrder: get('sortOrder') as 'asc' | 'desc' | undefined,
    limit,
    offset,
  };
}

const router = Router();

router.get('/search', (req: Request, res: Response) => {
  const engine = getSearchEngine();
  const result = engine.search(parseSearchParams(req));
  res.json(result);
});

router.get('/search/history', (_req: Request, res: Response) => {
  const metadata = getMetadataIndex();
  res.json({ history: metadata.getSearchHistory(20) });
});

router.delete('/search/history', (_req: Request, res: Response) => {
  const metadata = getMetadataIndex();
  metadata.clearSearchHistory();
  res.json({ success: true });
});

router.get('/search/popular', (_req: Request, res: Response) => {
  const metadata = getMetadataIndex();
  res.json({ popular: metadata.getPopularSearches(10) });
});

router.post('/search/track', (req: Request, res: Response) => {
  const metadata = getMetadataIndex();
  const query = req.body && typeof req.body.query === 'string' ? req.body.query : '';
  if (query.trim()) {
    metadata.recordSearch(query);
    res.json({ success: true });
  } else {
    res.status(400).json({ error: 'query is required' });
  }
});

export { router as searchRouter };

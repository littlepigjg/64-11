import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Lock,
  Box,
  Archive,
  Database,
  Loader2,
  ArrowUpDown,
  TrendingUp,
  X,
  Clock,
  Flame,
  Tag,
  User,
  RotateCcw,
} from 'lucide-react';
import { api } from '../api';
import type {
  PackageInfo,
  RegistryType,
  PackageSource,
  SearchSortBy,
  SearchFacets,
  SearchHistoryEntry,
  PopularSearchEntry,
} from '../types';
import { formatSize, formatRelativeTime } from '../utils';

const SORT_OPTIONS: { value: SearchSortBy; label: string }[] = [
  { value: 'relevance', label: '相关性' },
  { value: 'updatedAt', label: '更新时间' },
  { value: 'downloads', label: '下载量' },
  { value: 'size', label: '占用空间' },
  { value: 'name', label: '包名' },
];

export default function Packages() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [q, setQ] = useState(searchParams.get('q') || searchParams.get('search') || '');
  const [debouncedQ, setDebouncedQ] = useState(q);
  const [author, setAuthor] = useState(searchParams.get('author') || '');
  const [license, setLicense] = useState(searchParams.get('license') || '');
  const [selectedKeywords, setSelectedKeywords] = useState<string[]>(() => {
    const kw = searchParams.get('keywords');
    return kw ? kw.split(',').filter(Boolean) : [];
  });
  const [registry, setRegistry] = useState<RegistryType | ''>(
    (searchParams.get('registry') as RegistryType) || ''
  );
  const [source, setSource] = useState<PackageSource | ''>(
    (searchParams.get('source') as PackageSource) || ''
  );
  const [sortBy, setSortBy] = useState<SearchSortBy>(
    (searchParams.get('sortBy') as SearchSortBy) || 'updatedAt'
  );
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(
    (searchParams.get('sortOrder') as 'asc' | 'desc') || 'desc'
  );
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [packages, setPackages] = useState<PackageInfo[]>([]);
  const [facets, setFacets] = useState<SearchFacets>({ authors: [], licenses: [], keywords: [] });
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [history, setHistory] = useState<SearchHistoryEntry[]>([]);
  const [popular, setPopular] = useState<PopularSearchEntry[]>([]);
  const [showSuggest, setShowSuggest] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 350);
    return () => clearTimeout(t);
  }, [q]);

  const refreshHistory = useCallback(() => {
    api.getSearchHistory().then((r) => setHistory(r.history)).catch(() => {});
    api.getPopularSearches().then((r) => setPopular(r.popular)).catch(() => {});
  }, []);

  useEffect(() => {
    refreshHistory();
  }, [refreshHistory]);

  const loadSearch = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.search({
        q: debouncedQ || undefined,
        author: author || undefined,
        license: license || undefined,
        keywords: selectedKeywords.length ? selectedKeywords : undefined,
        registry: registry || undefined,
        source: source || undefined,
        sortBy,
        sortOrder,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });
      setPackages(result.packages);
      setFacets(result.facets);
      setTotal(result.total);
    } catch {
      setPackages([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [debouncedQ, author, license, selectedKeywords, registry, source, sortBy, sortOrder, page]);

  useEffect(() => {
    loadSearch();
  }, [loadSearch]);

  const trackQuery = useCallback(
    (query: string) => {
      if (query.trim()) {
        api.trackSearch(query).then(refreshHistory).catch(() => {});
      }
    },
    [refreshHistory]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setDebouncedQ(q);
    setPage(1);
    trackQuery(q);
    setShowSuggest(false);
  };

  const pickSuggestion = (query: string) => {
    setQ(query);
    setDebouncedQ(query);
    setPage(1);
    trackQuery(query);
    setShowSuggest(false);
  };

  const clearHistory = async () => {
    await api.clearSearchHistory().catch(() => {});
    setHistory([]);
    setPopular([]);
  };

  const toggleKeyword = (kw: string) => {
    setSelectedKeywords((prev) =>
      prev.includes(kw) ? prev.filter((k) => k !== kw) : [...prev, kw]
    );
    setPage(1);
  };

  const resetFilters = () => {
    setQ('');
    setDebouncedQ('');
    setAuthor('');
    setLicense('');
    setSelectedKeywords([]);
    setRegistry('');
    setSource('');
    setPage(1);
  };

  const handleDelete = async (pkg: PackageInfo, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm(`确认删除包 ${pkg.name}（包含所有版本）？此操作不可恢复。`)) return;
    await api.deletePackage(pkg.registry, pkg.name);
    loadSearch();
  };

  const handleSort = (col: SearchSortBy) => {
    if (sortBy === col) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(col);
      setSortOrder('desc');
    }
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const hasActiveFilters =
    !!q || !!author || !!license || selectedKeywords.length > 0 || !!registry || !!source;

  const availableFacetKeywords = facets.keywords.filter((k) => !selectedKeywords.includes(k.value));
  const licenseOptions = Array.from(
    new Set([license, ...facets.licenses.map((l) => l.value)].filter(Boolean))
  );

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">包搜索</h1>
          <p className="text-sm text-slate-500 mt-1">
            多维度检索本地缓存的 NPM 和 PyPI 包，共 {total} 个结果
          </p>
        </div>
      </div>

      <div className="card p-4 space-y-4">
        <form onSubmit={handleSubmit} className="flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[260px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              placeholder="全文搜索：包名、描述、关键词、作者、readme..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              onFocus={() => {
                if (blurTimer.current) {
                  clearTimeout(blurTimer.current);
                  blurTimer.current = null;
                }
                setShowSuggest(true);
              }}
              onBlur={() => {
                blurTimer.current = setTimeout(() => setShowSuggest(false), 150);
              }}
            />

            {showSuggest && (popular.length > 0 || history.length > 0) && (
              <div className="absolute z-30 left-0 right-0 mt-1 card p-3 max-h-80 overflow-y-auto shadow-lg">
                {popular.length > 0 && (
                  <div className="mb-3">
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 uppercase tracking-wide mb-2">
                      <Flame size={12} /> 热门搜索
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {popular.map((p) => (
                        <button
                          key={p.query}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => pickSuggestion(p.query)}
                          className="badge bg-orange-50 text-orange-700 hover:bg-orange-100 cursor-pointer"
                        >
                          {p.query}
                          <span className="ml-1 text-orange-400">{p.count}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {history.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="flex items-center gap-1.5 text-xs text-slate-400 uppercase tracking-wide">
                        <Clock size={12} /> 最近搜索
                      </span>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={clearHistory}
                        className="text-xs text-slate-400 hover:text-red-500"
                      >
                        清除
                      </button>
                    </div>
                    <div className="space-y-0.5">
                      {history.map((h) => (
                        <button
                          key={`${h.query}-${h.timestamp}`}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => pickSuggestion(h.query)}
                          className="w-full flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-slate-50 text-left"
                        >
                          <span className="text-sm text-slate-700 truncate">{h.query}</span>
                          <span className="text-xs text-slate-400 ml-2 shrink-0">
                            {formatRelativeTime(h.timestamp)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <select
            className="select"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as SearchSortBy);
              setPage(1);
            }}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                排序：{o.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-secondary"
            title={sortOrder === 'desc' ? '降序' : '升序'}
            onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
          >
            {sortOrder === 'desc' ? '降序' : '升序'}
          </button>

          <select
            className="select"
            value={registry}
            onChange={(e) => {
              setRegistry(e.target.value as RegistryType | '');
              setPage(1);
            }}
          >
            <option value="">全部仓库</option>
            <option value="npm">📦 NPM</option>
            <option value="pypi">🐍 PyPI</option>
          </select>

          <select
            className="select"
            value={source}
            onChange={(e) => {
              setSource(e.target.value as PackageSource | '');
              setPage(1);
            }}
          >
            <option value="">全部来源</option>
            <option value="cache">💾 代理缓存</option>
            <option value="private">🔒 私有包</option>
          </select>

          <div className="relative">
            <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-8 w-40"
              placeholder="作者"
              list="author-suggestions"
              value={author}
              onChange={(e) => {
                setAuthor(e.target.value);
                setPage(1);
              }}
            />
            <datalist id="author-suggestions">
              {facets.authors.map((a) => (
                <option key={a.value} value={a.value} />
              ))}
            </datalist>
          </div>

          <select
            className="select w-36"
            value={license}
            onChange={(e) => {
              setLicense(e.target.value);
              setPage(1);
            }}
          >
            <option value="">全部许可证</option>
            {licenseOptions.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button type="button" className="btn btn-ghost" onClick={resetFilters}>
              <RotateCcw size={14} /> 重置
            </button>
          )}
        </form>

        <div className="flex flex-wrap gap-2 items-center pt-3 border-t border-slate-100">
          <span className="flex items-center gap-1 text-xs text-slate-400 uppercase tracking-wide">
            <Tag size={12} /> 标签
          </span>
          {selectedKeywords.map((kw) => (
            <button
              key={`sel-${kw}`}
              type="button"
              onClick={() => toggleKeyword(kw)}
              className="badge bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
            >
              {kw}
              <X size={11} className="ml-1" />
            </button>
          ))}
          {availableFacetKeywords.map((kw) => (
            <button
              key={`fac-${kw.value}`}
              type="button"
              onClick={() => toggleKeyword(kw.value)}
              className="badge bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
            >
              {kw.value}
              <span className="ml-1 text-slate-400">{kw.count}</span>
            </button>
          ))}
          {selectedKeywords.length === 0 && facets.keywords.length === 0 && (
            <span className="text-xs text-slate-400">暂无标签数据，安装或上传带 keywords 的包后将在此显示</span>
          )}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th className="w-10"></th>
                <th className="cursor-pointer select-none" onClick={() => handleSort('name')}>
                  <span className="flex items-center gap-1">
                    包名 / 信息 <ArrowUpDown size={12} />
                  </span>
                </th>
                <th>仓库</th>
                <th>来源</th>
                <th>作者</th>
                <th>许可证</th>
                <th className="cursor-pointer select-none" onClick={() => handleSort('size')}>
                  <span className="flex items-center gap-1">
                    占用空间 <ArrowUpDown size={12} />
                  </span>
                </th>
                <th className="cursor-pointer select-none" onClick={() => handleSort('downloads')}>
                  <span className="flex items-center gap-1">
                    下载次数 <ArrowUpDown size={12} />
                  </span>
                </th>
                <th className="cursor-pointer select-none" onClick={() => handleSort('updatedAt')}>
                  <span className="flex items-center gap-1">
                    更新时间 <ArrowUpDown size={12} />
                  </span>
                </th>
                <th className="w-20 text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={10} className="py-12 text-center">
                    <Loader2 className="animate-spin text-indigo-600 mx-auto" size={24} />
                  </td>
                </tr>
              )}

              {!loading && packages.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-16 text-center">
                    <Box size={48} className="mx-auto text-slate-300 mb-3" />
                    <p className="text-slate-500">未找到符合条件的包</p>
                    <p className="text-sm text-slate-400 mt-1">
                      尝试调整筛选条件，或通过代理安装一些包
                    </p>
                  </td>
                </tr>
              )}

              {!loading &&
                packages.map((pkg) => (
                  <tr
                    key={`${pkg.registry}-${pkg.name}`}
                    className="cursor-pointer"
                    onClick={() => navigate(`/packages/${pkg.registry}/${encodeURIComponent(pkg.name)}`)}
                  >
                    <td>
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                          pkg.registry === 'npm' ? 'bg-orange-50 text-orange-600' : 'bg-sky-50 text-sky-600'
                        }`}
                      >
                        {pkg.registry === 'npm' ? <Archive size={16} /> : <Database size={16} />}
                      </div>
                    </td>
                    <td>
                      <div className="font-medium text-slate-800">{pkg.name}</div>
                      {pkg.description && (
                        <div className="text-xs text-slate-400 mt-0.5 truncate max-w-md">
                          {pkg.description}
                        </div>
                      )}
                      {pkg.keywords && pkg.keywords.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {pkg.keywords.slice(0, 4).map((kw) => (
                            <span
                              key={kw}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500"
                            >
                              {kw}
                            </span>
                          ))}
                          {pkg.keywords.length > 4 && (
                            <span className="text-[10px] text-slate-400">
                              +{pkg.keywords.length - 4}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          pkg.registry === 'npm'
                            ? 'bg-orange-100 text-orange-700'
                            : 'bg-sky-100 text-sky-700'
                        }`}
                      >
                        {pkg.registry.toUpperCase()}
                      </span>
                    </td>
                    <td>
                      {pkg.source === 'private' ? (
                        <span className="badge bg-rose-100 text-rose-700">
                          <Lock size={10} className="mr-1" /> 私有
                        </span>
                      ) : (
                        <span className="badge bg-emerald-100 text-emerald-700">💾 缓存</span>
                      )}
                    </td>
                    <td className="text-sm text-slate-600 max-w-[140px] truncate">
                      {pkg.author || <span className="text-slate-300">-</span>}
                    </td>
                    <td>
                      {pkg.license ? (
                        <span className="text-xs px-2 py-0.5 rounded bg-violet-50 text-violet-700">
                          {pkg.license}
                        </span>
                      ) : (
                        <span className="text-slate-300 text-sm">-</span>
                      )}
                    </td>
                    <td className="font-mono text-sm text-slate-700">
                      {formatSize(pkg.totalSize)}
                      <div className="text-xs text-slate-400">
                        {pkg.versions.length} 个版本
                      </div>
                    </td>
                    <td>
                      <span className="inline-flex items-center gap-1 text-sm text-slate-600">
                        <TrendingUp size={12} />
                        {pkg.downloadCount}
                      </span>
                    </td>
                    <td className="text-sm text-slate-500">{formatRelativeTime(pkg.updatedAt)}</td>
                    <td className="text-right">
                      <button
                        className="btn btn-ghost p-2 text-slate-400 hover:text-red-600 hover:bg-red-50"
                        onClick={(e) => handleDelete(pkg, e)}
                        title="删除"
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between p-4 border-t border-slate-100">
            <div className="text-sm text-slate-500">
              第 {page} / {totalPages} 页，共 {total} 条
            </div>
            <div className="flex items-center gap-1">
              <button
                className="btn btn-ghost p-2"
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={16} />
              </button>
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pn: number;
                if (totalPages <= 5) {
                  pn = i + 1;
                } else if (page <= 3) {
                  pn = i + 1;
                } else if (page >= totalPages - 2) {
                  pn = totalPages - 4 + i;
                } else {
                  pn = page - 2 + i;
                }
                return (
                  <button
                    key={pn}
                    className={`btn p-2 min-w-9 ${
                      pn === page ? 'btn-primary' : 'btn-ghost'
                    }`}
                    onClick={() => setPage(pn)}
                  >
                    {pn}
                  </button>
                );
              })}
              <button
                className="btn btn-ghost p-2"
                disabled={page === totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>

      {!loading && packages.length > 0 && (
        <div className="flex items-center gap-1.5 text-slate-400 text-sm">
          <Filter size={14} />
          全文检索支持包名、描述、关键词、作者与 readme 内容
        </div>
      )}
    </div>
  );
}

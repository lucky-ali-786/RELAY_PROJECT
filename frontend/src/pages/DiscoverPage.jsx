import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  MagnifyingGlass,
  SlidersHorizontal,
} from '@phosphor-icons/react';
import FounderDrawer from '../components/FounderDrawer.jsx';
import { api, extractApiError } from '../services/api.js';

const MAX_BATCH = 5;
const STAGES = ['All', 'Seed', 'Series A', 'Growth'];

export default function DiscoverPage() {
  const navigate = useNavigate();

  const [founders, setFounders] = useState([]);
  const [facets, setFacets] = useState({ sectors: [], cities: [], stages: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('All');
  const [city, setCity] = useState('All');
  const [stage, setStage] = useState('All');
  const [hiringOnly, setHiringOnly] = useState(false);

  const [selectedIds, setSelectedIds] = useState([]);
  const [activeFounder, setActiveFounder] = useState(null);
  const [drafting, setDrafting] = useState(false);

  const loadFounders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/api/founders', {
        params: {
          search: search.trim() || undefined,
          sector: sector !== 'All' ? sector : undefined,
          city: city !== 'All' ? city : undefined,
          stage: stage !== 'All' ? stage : undefined,
          hiringOnly: hiringOnly ? 'true' : undefined,
        },
      });
      setFounders(data.founders || []);
      if (data.facets) setFacets(data.facets);
    } catch (err) {
      setError(extractApiError(err, 'Could not load founder matches.'));
    } finally {
      setLoading(false);
    }
  }, [search, sector, city, stage, hiringOnly]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadFounders();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadFounders]);

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= MAX_BATCH) return prev;
      return [...prev, id];
    });
  };

  const handleDraftBatch = async (ids) => {
    if (!ids || ids.length === 0) return;
    setDrafting(true);
    setError('');
    try {
      const { data } = await api.post('/api/outreach/draft-batch', {
        founderIds: ids,
      });
      const firstId = data.drafts?.[0]?.id;
      setSelectedIds([]);
      setActiveFounder(null);
      navigate(firstId ? `/drafts?id=${encodeURIComponent(firstId)}` : '/drafts');
    } catch (err) {
      setError(extractApiError(err, 'Could not create drafts right now.'));
    } finally {
      setDrafting(false);
    }
  };

  const handleDraftSingle = (founder) => {
    if (founder.outreachId) {
      setActiveFounder(null);
      navigate(`/drafts?id=${encodeURIComponent(founder.outreachId)}`);
      return;
    }
    handleDraftBatch([founder.id]);
  };

  const resetFilters = () => {
    setSearch('');
    setSector('All');
    setCity('All');
    setStage('All');
    setHiringOnly(false);
  };

  const hasActiveFilters =
    Boolean(search.trim()) ||
    sector !== 'All' ||
    city !== 'All' ||
    stage !== 'All' ||
    hiringOnly;

  const sectorOptions =
    facets.sectors.length > 0
      ? ['All', ...facets.sectors]
      : ['All', 'AI', 'DevTools', 'FinTech', 'SaaS', 'Consumer'];

  return (
    <div className="max-w-[1260px] mx-auto px-5 sm:px-8 py-8 pb-24 lg:pb-12">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E2E5EC] dark:border-[#252A36]">
        <div>
          <h1 className="font-display text-[26px] font-semibold tracking-[-0.025em] text-[#111827] dark:text-[#F3F4F6]">
            Discover Founders
          </h1>
          <p className="mt-1 text-[14px] text-[#4B5563] dark:text-[#9CA3AF]">
            {loading
              ? 'Ranking founders against your background...'
              : `${founders.length} Indian startup founders matched to your background and open roles.`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/profile')}
          className="self-start sm:self-auto h-9 px-3.5 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-white dark:bg-[#12151C] hover:bg-[#F0F2F6] dark:hover:bg-[#1A1E28] text-[13.5px] font-medium text-[#111827] dark:text-[#F3F4F6] transition-colors whitespace-nowrap shrink-0"
        >
          Edit Background
        </button>
      </header>

      <div className="mt-7 grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-8 items-start">
        <aside
          aria-label="Filter founders"
          className="lg:sticky lg:top-24 bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] rounded-xl p-5 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[14px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
              Filters
            </h2>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-[12.5px] font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
              >
                Reset
              </button>
            )}
          </div>

          <div className="relative">
            <MagnifyingGlass
              size={15}
              weight="regular"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280] pointer-events-none"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, startup, college..."
              aria-label="Search founders and startups"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#F6F7F9] dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36] text-[13px] text-[#111827] dark:text-[#F3F4F6] placeholder:text-[#6B7280] focus:bg-white dark:focus:bg-[#12151C] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <p className="text-[12px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">Sector</p>
            <div className="space-y-0.5 max-h-[210px] overflow-y-auto pr-1" data-lenis-prevent>
              {sectorOptions.map((item) => {
                const active = sector === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setSector(item)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[13px] transition-colors ${
                      active
                        ? 'bg-[#EFF6FF] text-[#1D4ED8] font-medium dark:bg-[#1E3A8A]/35 dark:text-[#93C5FD]'
                        : 'text-[#4B5563] dark:text-[#9CA3AF] hover:bg-[#F6F7F9] dark:hover:bg-[#1A1E28] hover:text-[#111827] dark:hover:text-[#F3F4F6]'
                    }`}
                  >
                    {item === 'All' ? 'All sectors' : item}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[12px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">Stage</p>
            <div className="grid grid-cols-2 gap-1.5">
              {STAGES.map((item) => {
                const active = stage === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setStage(item)}
                    className={`h-8 px-2 rounded-lg text-[12.5px] font-medium border transition-colors ${
                      active
                        ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white dark:bg-[#2563EB] dark:border-[#2563EB]'
                        : 'bg-[#F6F7F9] dark:bg-[#1A1E28] border-[#E2E5EC] dark:border-[#252A36] text-[#4B5563] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6]'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="discover-city"
              className="text-[12px] font-medium text-[#6B7280] dark:text-[#9CA3AF]"
            >
              City hub
            </label>
            <select
              id="discover-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-[#F6F7F9] dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36] text-[13px] text-[#111827] dark:text-[#F3F4F6] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none"
            >
              <option value="All">All cities</option>
              {facets.cities.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <label className="pt-2 border-t border-[#E2E5EC] dark:border-[#252A36] flex items-center justify-between gap-3 cursor-pointer select-none">
            <span className="text-[13px] font-medium text-[#111827] dark:text-[#E5E7EB]">
              Actively hiring only
            </span>
            <input
              type="checkbox"
              checked={hiringOnly}
              onChange={(e) => setHiringOnly(e.target.checked)}
              className="w-4 h-4 accent-[#1D4ED8] dark:accent-[#3B82F6] rounded"
            />
          </label>

          <div className="pt-4 border-t border-[#E2E5EC] dark:border-[#252A36] space-y-2.5">
            <div className="flex items-center justify-between text-[12.5px]">
              <span className="text-[#4B5563] dark:text-[#9CA3AF]">Batch selection</span>
              <span className="font-mono-data font-medium text-[#111827] dark:text-[#F3F4F6]">
                {selectedIds.length}/{MAX_BATCH}
              </span>
            </div>
            <button
              type="button"
              disabled={selectedIds.length === 0 || drafting}
              onClick={() => handleDraftBatch(selectedIds)}
              className="w-full h-9 px-3.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-[13px] font-medium transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              {drafting
                ? 'Drafting...'
                : selectedIds.length > 0
                  ? `Draft Emails (${selectedIds.length})`
                  : 'Select founders to draft'}
            </button>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="w-full text-center text-[12px] text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F3F4F6]"
              >
                Clear selection
              </button>
            )}
          </div>
        </aside>

        <section aria-label="Matched founders" className="min-w-0 space-y-4">
          {error && (
            <div className="px-4 py-3 rounded-xl bg-[#FEF2F2] text-[#B91C1C] dark:bg-[#450A0A]/50 dark:text-[#FCA5A5] border border-[#FECACA] dark:border-[#7F1D1D] text-[13.5px]">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] rounded-xl p-5 space-y-3 animate-pulse"
                >
                  <div className="flex justify-between">
                    <div className="h-4 w-40 bg-[#EEF0F4] dark:bg-[#1A1E28] rounded" />
                    <div className="h-4 w-12 bg-[#EEF0F4] dark:bg-[#1A1E28] rounded" />
                  </div>
                  <div className="h-3 w-56 bg-[#EEF0F4] dark:bg-[#1A1E28] rounded" />
                  <div className="h-8 w-full bg-[#F6F7F9] dark:bg-[#1A1E28]/60 rounded" />
                </div>
              ))}
            </div>
          ) : founders.length === 0 ? (
            <div className="bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] rounded-xl px-6 py-16 text-center space-y-3">
              <SlidersHorizontal size={26} weight="regular" className="mx-auto text-[#6B7280]" />
              <h2 className="font-display text-[19px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                No founders match those filters
              </h2>
              <p className="text-[14px] text-[#4B5563] dark:text-[#9CA3AF] max-w-md mx-auto">
                Try broadening your sector, stage, or city selection to see more matched founders.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 h-9 px-4 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-[#F6F7F9] dark:bg-[#1A1E28] text-[13px] font-medium text-[#111827] dark:text-[#F3F4F6]"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {founders.map((founder) => {
                const checked = selectedIds.includes(founder.id);
                const selectionFull = !checked && selectedIds.length >= MAX_BATCH;
                const primaryReason = (founder.matchReasons || [])[0] || 'Aligned domain focus';

                return (
                  <article
                    key={founder.id}
                    className={`bg-white dark:bg-[#12151C] border rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                      checked
                        ? 'border-[#1D4ED8] dark:border-[#3B82F6] ring-1 ring-[#1D4ED8]/15 dark:ring-[#3B82F6]/20'
                        : 'border-[#E2E5EC] dark:border-[#252A36] hover:border-[#CBD2DF] dark:hover:border-[#363D4E]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <label className="pt-0.5 flex items-center cursor-pointer shrink-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={selectionFull}
                              onChange={() => toggleSelect(founder.id)}
                              aria-label={`Select ${founder.name} at ${founder.startup.name}`}
                              className="sr-only"
                            />
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                                checked
                                  ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white dark:bg-[#2563EB] dark:border-[#2563EB]'
                                  : selectionFull
                                    ? 'bg-[#F0F2F6] dark:bg-[#1A1E28] border-[#E2E5EC] dark:border-[#252A36] opacity-40'
                                    : 'bg-white dark:bg-[#1A1E28] border-[#CBD2DF] dark:border-[#363D4E]'
                              }`}
                            >
                              {checked && <Check size={11} weight="bold" />}
                            </span>
                          </label>

                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setActiveFounder(founder)}
                              className="text-left group"
                            >
                              <h3 className="font-display text-[16px] font-semibold tracking-[-0.015em] text-[#111827] dark:text-[#F3F4F6] group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors truncate">
                                {founder.name}
                              </h3>
                              <p className="text-[13px] text-[#4B5563] dark:text-[#9CA3AF] truncate">
                                {founder.role},{' '}
                                <span className="font-medium text-[#111827] dark:text-[#E5E7EB]">
                                  {founder.startup.name}
                                </span>
                              </p>
                            </button>
                          </div>
                        </div>

                        <span
                          className={`font-mono-data text-[13.5px] font-medium shrink-0 ${
                            founder.matchScore >= 80
                              ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                              : 'text-[#4B5563] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {founder.matchScore}%
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-[12.5px] text-[#6B7280] dark:text-[#9CA3AF] flex-wrap">
                        <span>{founder.startup.city}</span>
                        <span aria-hidden="true">·</span>
                        <span>{founder.startup.sector}</span>
                        <span aria-hidden="true">·</span>
                        <span>{founder.startup.stage}</span>
                        {founder.isHiring && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium status-emerald">
                              {founder.startup.openRoles.length}{' '}
                              {founder.startup.openRoles.length === 1 ? 'open role' : 'open roles'}
                            </span>
                          </>
                        )}
                      </div>

                      <p className="text-[13.5px] leading-relaxed text-[#4B5563] dark:text-[#9CA3AF] line-clamp-2">
                        {founder.startup.description}
                      </p>
                    </div>

                    <div className="pt-3.5 border-t border-[#E2E5EC] dark:border-[#252A36] flex items-center justify-between gap-3">
                      <span className="text-[12.5px] text-[#4B5563] dark:text-[#9CA3AF] truncate">
                        {primaryReason}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveFounder(founder)}
                        className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline whitespace-nowrap shrink-0"
                      >
                        <span>Inspect</span>
                        <ArrowRight size={13} weight="regular" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {selectedIds.length > 0 && (
        <div className="lg:hidden fixed bottom-4 left-4 right-4 z-40 bg-[#111827] dark:bg-[#1A1E28] border border-[#252A36] text-white rounded-xl px-4 py-3 shadow-lg flex items-center justify-between gap-3">
          <span className="font-mono-data text-[13px]">
            {selectedIds.length}/{MAX_BATCH} selected
          </span>
          <button
            type="button"
            disabled={drafting}
            onClick={() => handleDraftBatch(selectedIds)}
            className="h-8 px-3.5 rounded-lg bg-[#2563EB] text-white text-[13px] font-medium whitespace-nowrap"
          >
            {drafting ? 'Drafting...' : `Draft Emails (${selectedIds.length})`}
          </button>
        </div>
      )}

      <FounderDrawer
        founder={activeFounder}
        onClose={() => setActiveFounder(null)}
        onDraft={handleDraftSingle}
        drafting={drafting}
      />
    </div>
  );
}

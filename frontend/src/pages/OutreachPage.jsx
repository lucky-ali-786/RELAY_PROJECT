import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowClockwise,
  ArrowLeft,
  ArrowUpRight,
  Clock,
  DownloadSimple,
  EnvelopeSimple,
  MagnifyingGlass,
  PaperPlaneTilt,
} from '@phosphor-icons/react';
import { api, extractApiError } from '../services/api.js';
import {
  formatShortTimestamp,
  getStatusDisplay,
  sanitizePreviewText,
} from '../utils/linter.js';

const FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'SCHEDULED', label: 'Scheduled' },
  { id: 'SENT', label: 'Sent' },
  { id: 'FOLLOWUP_PENDING', label: 'Follow-Up' },
  { id: 'REPLIED', label: 'Replied' },
  { id: 'FAILED', label: 'Needs Attention' },
];

function followUpShortLabel(item) {
  if (item.followUpStatus === 'SCHEDULED') {
    return `Follow-up in ${item.followUpDelayDays || 3}d`;
  }
  if (item.followUpStatus === 'SENT') return 'Follow-up sent';
  if (item.followUpStatus === 'CANCELLED') return 'Follow-up cancelled';
  return '';
}

function followUpDetailLabel(item) {
  if (item.followUpStatus === 'SCHEDULED') {
    return `Scheduled to send ${item.followUpDelayDays || 3} days after initial outreach`;
  }
  if (item.followUpStatus === 'SENT') {
    return item.followUpSentAt
      ? `Sent ${formatShortTimestamp(item.followUpSentAt)}`
      : 'Follow-up sent';
  }
  if (item.followUpStatus === 'CANCELLED') {
    return 'Cancelled automatically after reply';
  }
  if (item.followUpEnabled) {
    return `Will schedule ${item.followUpDelayDays || 3} days after sending`;
  }
  return 'No follow-up configured';
}

export default function OutreachPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('ALL');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const [retryingId, setRetryingId] = useState('');
  const [updatingId, setUpdatingId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const loadOutreach = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/api/outreach');
      const list = data.outreach || [];
      setItems(list);
      setSelectedId((prev) => {
        if (prev && list.some((item) => item.id === prev)) return prev;
        return list[0]?.id || '';
      });
    } catch (err) {
      setError(extractApiError(err, 'Could not load outreach history.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOutreach();
  }, [loadOutreach]);

  const counts = useMemo(
    () => ({
      ALL: items.length,
      SCHEDULED: items.filter((i) => i.status === 'SCHEDULED').length,
      SENT: items.filter((i) => i.status === 'SENT').length,
      FOLLOWUP_PENDING: items.filter((i) => i.followUpStatus === 'SCHEDULED').length,
      REPLIED: items.filter((i) => i.status === 'REPLIED' || i.status === 'MEETING').length,
      FAILED: items.filter((i) => i.status === 'FAILED').length,
    }),
    [items],
  );

  const filteredItems = useMemo(() => {
    let list = items;
    switch (activeTab) {
      case 'SCHEDULED':
        list = list.filter((i) => i.status === 'SCHEDULED');
        break;
      case 'SENT':
        list = list.filter((i) => i.status === 'SENT');
        break;
      case 'FOLLOWUP_PENDING':
        list = list.filter((i) => i.followUpStatus === 'SCHEDULED');
        break;
      case 'REPLIED':
        list = list.filter((i) => i.status === 'REPLIED' || i.status === 'MEETING');
        break;
      case 'FAILED':
        list = list.filter((i) => i.status === 'FAILED');
        break;
      default:
        break;
    }

    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((item) => {
      const hay =
        `${item.founder?.name || ''} ${item.startup?.name || ''} ${item.subject || ''} ${item.body || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, activeTab, query]);

  useEffect(() => {
    if (filteredItems.length === 0) {
      setSelectedId('');
      setMobileDetailOpen(false);
      return;
    }
    if (!filteredItems.some((item) => item.id === selectedId)) {
      setSelectedId(filteredItems[0].id);
    }
  }, [filteredItems, selectedId]);

  const activeThread = useMemo(
    () => filteredItems.find((item) => item.id === selectedId) || null,
    [filteredItems, selectedId],
  );

  const handleSelectThread = (id) => {
    setSelectedId(id);
    setMobileDetailOpen(true);
    setFeedback('');
    setError('');
  };

  const handleStatusChange = async (item, nextStatus) => {
    setUpdatingId(item.id);
    setError('');
    setFeedback('');
    try {
      const { data } = await api.patch(`/api/outreach/${item.id}`, {
        status: nextStatus,
      });
      setItems((prev) => prev.map((row) => (row.id === item.id ? data.outreach : row)));
      if (nextStatus === 'REPLIED' || nextStatus === 'MEETING') {
        setFeedback(
          item.followUpStatus === 'SCHEDULED'
            ? `Updated ${item.founder?.name} and cancelled the scheduled follow-up.`
            : `Updated status for ${item.founder?.name}.`,
        );
      } else {
        setFeedback(`Updated status for ${item.founder?.name}.`);
      }
    } catch (err) {
      setError(extractApiError(err, 'Could not update status.'));
    } finally {
      setUpdatingId('');
    }
  };

  const handleRetry = async (item) => {
    setRetryingId(item.id);
    setError('');
    setFeedback('');
    try {
      const { data } = await api.post(`/api/outreach/${item.id}/retry`);
      setItems((prev) => prev.map((row) => (row.id === item.id ? data.outreach : row)));
      setFeedback(`Retried delivery for ${item.founder?.name}.`);
    } catch (err) {
      setError(extractApiError(err, 'Could not retry sending right now.'));
    } finally {
      setRetryingId('');
    }
  };

  const handleExportCsv = async () => {
    setError('');
    try {
      const res = await api.get('/api/outreach/export', { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'relay-outreach.csv');
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setFeedback('Exported outreach history as CSV.');
    } catch (err) {
      setError(extractApiError(err, 'Could not export CSV.'));
    }
  };

  const activeStatusInfo = activeThread ? getStatusDisplay(activeThread.status) : null;
  const activeTimestamp = activeThread
    ? activeThread.status === 'SCHEDULED'
      ? activeThread.scheduledFor
      : activeThread.sentAt || activeThread.updatedAt
    : null;

  return (
    <div className="max-w-[1260px] mx-auto px-5 sm:px-8 py-7 space-y-4">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter outreach by status"
          className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] overflow-x-auto"
        >
          {FILTERS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`h-8 px-3 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#1D4ED8] text-white dark:bg-[#2563EB]'
                    : 'text-[#4B5563] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono-data text-[11px] ${
                    active ? 'text-white/80' : 'text-[#6B7280]'
                  }`}
                >
                  {counts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative flex-1 sm:w-64 sm:flex-none">
            <MagnifyingGlass
              size={15}
              weight="regular"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280] pointer-events-none"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search threads..."
              aria-label="Search outreach threads"
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] text-[13px] text-[#111827] dark:text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none transition-colors"
            />
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={items.length === 0}
            className="h-10 px-3.5 rounded-xl border border-[#E2E5EC] dark:border-[#252A36] bg-white dark:bg-[#12151C] hover:bg-[#F0F2F6] dark:hover:bg-[#1A1E28] text-[13px] font-medium text-[#111827] dark:text-[#F3F4F6] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            <DownloadSimple size={15} weight="regular" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-xl bg-[#F0FDF4] dark:bg-[#052E16]/50 border border-[#BBF7D0] dark:border-[#166534] text-[13px] text-[#15803D] dark:text-[#86EFAC]">
          {feedback}
        </div>
      )}

      {error && (
        <div className="px-4 py-2.5 rounded-xl bg-[#FEF2F2] dark:bg-[#450A0A]/50 border border-[#FECACA] dark:border-[#7F1D1D] text-[13px] text-[#B91C1C] dark:text-[#FCA5A5]">
          {error}
        </div>
      )}

      <section
        aria-label="Outreach inbox"
        className="bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] rounded-xl overflow-hidden lg:h-[calc(100vh-192px)] lg:min-h-[560px]"
      >
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] h-full divide-y lg:divide-y-0 lg:divide-x divide-[#E2E5EC] dark:divide-[#252A36]">
            <div className="divide-y divide-[#E2E5EC] dark:divide-[#252A36]">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="p-4 space-y-2 animate-pulse">
                  <div className="flex justify-between">
                    <div className="h-3.5 w-32 bg-[#EEF0F4] dark:bg-[#1A1E28] rounded" />
                    <div className="h-3 w-16 bg-[#EEF0F4] dark:bg-[#1A1E28] rounded" />
                  </div>
                  <div className="h-3.5 w-52 bg-[#EEF0F4] dark:bg-[#1A1E28] rounded" />
                  <div className="h-3 w-28 bg-[#F6F7F9] dark:bg-[#1A1E28]/60 rounded" />
                </div>
              ))}
            </div>
            <div className="hidden lg:flex items-center justify-center p-10 text-[13.5px] text-[#6B7280]">
              Loading outreach threads...
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="h-full min-h-[380px] flex flex-col items-center justify-center px-6 py-16 text-center space-y-3">
            <PaperPlaneTilt size={28} weight="regular" className="text-[#6B7280]" />
            <h1 className="font-display text-[20px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
              Your outreach inbox is empty
            </h1>
            <p className="text-[14px] text-[#4B5563] dark:text-[#9CA3AF] max-w-md">
              Draft and send emails from your workspace and every conversation will appear here.
            </p>
            <button
              type="button"
              onClick={() => navigate('/discover')}
              className="mt-2 h-9 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] text-white text-[13.5px] font-medium transition-colors"
            >
              Discover Founders
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="h-full min-h-[360px] flex flex-col items-center justify-center px-6 py-16 text-center space-y-3">
            <EnvelopeSimple size={26} weight="regular" className="text-[#6B7280]" />
            <h2 className="font-display text-[19px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
              No matching threads
            </h2>
            <p className="text-[14px] text-[#4B5563] dark:text-[#9CA3AF] max-w-md">
              Try clearing your search or switching back to all outreach threads.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveTab('ALL');
                setQuery('');
              }}
              className="mt-2 h-9 px-4 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-[#F6F7F9] dark:bg-[#1A1E28] text-[13px] font-medium text-[#111827] dark:text-[#F3F4F6]"
            >
              Show all threads
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] h-full lg:divide-x divide-[#E2E5EC] dark:divide-[#252A36]">
            <aside
              aria-label="Outreach threads"
              className={`${
                mobileDetailOpen ? 'hidden lg:flex' : 'flex'
              } flex-col h-full min-h-0 overflow-hidden`}
            >
              <div className="px-4 py-3 border-b border-[#E2E5EC] dark:border-[#252A36] flex items-center justify-between shrink-0">
                <h1 className="font-display text-[15px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Outreach
                </h1>
                <span className="font-mono-data text-[12px] text-[#6B7280] dark:text-[#9CA3AF]">
                  {filteredItems.length} {filteredItems.length === 1 ? 'thread' : 'threads'}
                </span>
              </div>

              <div
                className="flex-1 overflow-y-auto divide-y divide-[#E2E5EC] dark:divide-[#252A36]"
                data-lenis-prevent
              >
                {filteredItems.map((item) => {
                  const selected = item.id === activeThread?.id;
                  const statusInfo = getStatusDisplay(item.status);
                  const rowTime =
                    item.status === 'SCHEDULED'
                      ? item.scheduledFor
                      : item.sentAt || item.updatedAt;
                  const fuNote = followUpShortLabel(item);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectThread(item.id)}
                      aria-current={selected ? 'true' : undefined}
                      className={`w-full text-left px-4 py-3.5 transition-colors space-y-1.5 ${
                        selected
                          ? 'bg-[#EFF6FF]/80 dark:bg-[#1E3A8A]/25'
                          : 'hover:bg-[#F6F7F9] dark:hover:bg-[#1A1E28]/60'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-[14.5px] font-semibold text-[#111827] dark:text-[#F3F4F6] truncate">
                          {item.founder?.name || 'Founder'}
                        </span>
                        <span className="font-mono-data text-[11px] text-[#6B7280] dark:text-[#9CA3AF] whitespace-nowrap shrink-0">
                          {formatShortTimestamp(rowTime)}
                        </span>
                      </div>

                      <p className="text-[13px] font-medium text-[#111827] dark:text-[#E5E7EB] truncate">
                        {sanitizePreviewText(item.subject) || 'Untitled draft'}
                      </p>

                      <div className="flex items-center gap-1.5 text-[12px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
                        <span className="truncate">{item.startup?.name}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium shrink-0 ${statusInfo.textClass}`}>
                          {statusInfo.label}
                        </span>
                        {fuNote && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{fuNote}</span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            <div
              aria-label="Selected thread details"
              className={`${
                mobileDetailOpen ? 'flex' : 'hidden lg:flex'
              } flex-col h-full min-h-0 overflow-hidden bg-white dark:bg-[#12151C]`}
            >
              {activeThread ? (
                <>
                  <div className="px-6 py-4 border-b border-[#E2E5EC] dark:border-[#252A36] flex flex-col sm:flex-row sm:items-start justify-between gap-4 shrink-0">
                    <div className="min-w-0 space-y-1">
                      <button
                        type="button"
                        onClick={() => setMobileDetailOpen(false)}
                        className="lg:hidden inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#1D4ED8] dark:text-[#60A5FA] mb-1"
                      >
                        <ArrowLeft size={14} weight="regular" />
                        <span>Back to threads</span>
                      </button>

                      <div className="flex items-baseline gap-2.5 flex-wrap">
                        <h2 className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[#111827] dark:text-[#F3F4F6]">
                          {activeThread.founder?.name || 'Founder'}
                        </h2>
                        <span className="text-[13.5px] text-[#4B5563] dark:text-[#9CA3AF]">
                          {activeThread.founder?.role}
                          {activeThread.startup?.name ? `, ${activeThread.startup.name}` : ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-[12.5px] text-[#6B7280] dark:text-[#9CA3AF] flex-wrap">
                        <span className="font-mono-data">
                          {activeThread.intendedRecipient || activeThread.founder?.inferredEmail}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium ${activeStatusInfo?.textClass || ''}`}>
                          {activeStatusInfo?.label}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-data">
                          {formatShortTimestamp(activeTimestamp)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      {activeThread.status === 'FAILED' ? (
                        <button
                          type="button"
                          disabled={retryingId === activeThread.id}
                          onClick={() => handleRetry(activeThread)}
                          className="h-9 px-3.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] text-white text-[13px] font-medium transition-colors inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
                        >
                          <ArrowClockwise
                            size={14}
                            weight="regular"
                            className={retryingId === activeThread.id ? 'animate-spin' : ''}
                          />
                          <span>
                            {retryingId === activeThread.id ? 'Retrying...' : 'Retry send'}
                          </span>
                        </button>
                      ) : activeThread.status === 'DRAFT' || activeThread.status === 'DRAFTING' ? (
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/drafts?id=${encodeURIComponent(activeThread.id)}`)
                          }
                          className="h-9 px-3.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] text-white text-[13px] font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <span>Open in Drafts</span>
                          <ArrowUpRight size={14} weight="regular" />
                        </button>
                      ) : (
                        <>
                          <select
                            aria-label={`Update status for ${activeThread.founder?.name || 'founder'}`}
                            value={activeThread.status}
                            disabled={updatingId === activeThread.id}
                            onChange={(e) => handleStatusChange(activeThread, e.target.value)}
                            className="h-9 px-3 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-[#F6F7F9] dark:bg-[#1A1E28] text-[13px] font-medium text-[#111827] dark:text-[#F3F4F6] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none"
                          >
                            <option value="SENT">No Response</option>
                            <option value="REPLIED">Mark as Replied</option>
                            <option value="MEETING">Meeting Booked</option>
                          </select>

                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/drafts?id=${encodeURIComponent(activeThread.id)}`)
                            }
                            className="h-9 px-3 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-white dark:bg-[#1A1E28] hover:bg-[#F0F2F6] dark:hover:bg-[#252A36] text-[13px] font-medium text-[#4B5563] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6] transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <span>View in Drafts</span>
                            <ArrowUpRight size={13} weight="regular" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div
                    className="flex-1 overflow-y-auto px-6 py-6 space-y-6"
                    data-lenis-prevent
                  >
                    {activeThread.status === 'FAILED' && activeThread.errorMessage && (
                      <div className="px-4 py-3 rounded-lg bg-[#FEF2F2] dark:bg-[#450A0A]/50 border border-[#FECACA] dark:border-[#7F1D1D] text-[13px] text-[#B91C1C] dark:text-[#FCA5A5]">
                        {activeThread.errorMessage}
                      </div>
                    )}

                    <article className="space-y-3">
                      <h3 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[#111827] dark:text-[#F3F4F6]">
                        {sanitizePreviewText(activeThread.subject) || 'Untitled draft'}
                      </h3>
                      <div className="text-[14.5px] leading-[1.68] text-[#111827] dark:text-[#E5E7EB] whitespace-pre-wrap max-w-[68ch]">
                        {sanitizePreviewText(activeThread.body) || 'No message body written yet.'}
                      </div>
                    </article>

                    <div className="pt-5 border-t border-[#E2E5EC] dark:border-[#252A36] space-y-2.5">
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                          <Clock size={14} weight="regular" className="text-[#6B7280]" />
                          <span>Follow-up</span>
                        </span>
                        <span className="text-[12.5px] text-[#6B7280] dark:text-[#9CA3AF]">
                          {followUpDetailLabel(activeThread)}
                        </span>
                      </div>

                      {activeThread.followUpBody && (
                        <p className="text-[13.5px] leading-relaxed text-[#4B5563] dark:text-[#9CA3AF] whitespace-pre-wrap max-w-[68ch] bg-[#F6F7F9] dark:bg-[#0B0D12]/70 border border-[#E2E5EC] dark:border-[#252A36] rounded-lg p-3.5">
                          {sanitizePreviewText(activeThread.followUpBody)}
                        </p>
                      )}
                    </div>

                    {activeThread.usedFacts?.length > 0 && (
                      <div className="pt-5 border-t border-[#E2E5EC] dark:border-[#252A36] space-y-1.5">
                        <p className="text-[12px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                          Grounded in shared facts
                        </p>
                        <p className="text-[13px] text-[#4B5563] dark:text-[#9CA3AF]">
                          {activeThread.usedFacts.join(' · ')}
                        </p>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center p-10 text-[13.5px] text-[#6B7280]">
                  Select a thread on the left to read its details.
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowsClockwise,
  CheckCircle,
  Clock,
  EnvelopeSimple,
  PaperPlaneTilt,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, extractApiError } from '../services/api.js';
import {
  formatShortTimestamp,
  getStatusDisplay,
  lintDraftClient,
  sanitizePreviewText,
} from '../utils/linter.js';

const TONES = [
  { id: 'DIRECT_BUILDER', label: 'Direct' },
  { id: 'WARM_PEER', label: 'Warm' },
  { id: 'ULTRA_SHORT', label: 'Brief' },
];

export default function DraftsPage() {
  const { demoFastFollowUp } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [drafts, setDrafts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(searchParams.get('id') || '');

  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [tone, setTone] = useState('DIRECT_BUILDER');
  const [followUpEnabled, setFollowUpEnabled] = useState(false);
  const [followUpDelayDays, setFollowUpDelayDays] = useState(3);
  const [followUpBody, setFollowUpBody] = useState('');

  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [delayMinutes, setDelayMinutes] = useState(1);
  const [customScheduleTime, setCustomScheduleTime] = useState('');

  const [regenerating, setRegenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadDrafts = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/outreach');
      const items = data.outreach || [];
      setDrafts(items);
      const paramId = searchParams.get('id');
      if (paramId && items.some((i) => i.id === paramId)) {
        setSelectedId(paramId);
      } else if (!selectedId && items.length > 0) {
        const preferred =
          items.find((i) => i.status === 'DRAFT' || i.status === 'DRAFTING') || items[0];
        setSelectedId(preferred.id);
      }
    } catch (err) {
      setError(extractApiError(err, 'Could not load drafts.'));
    } finally {
      setLoading(false);
    }
  }, [searchParams, selectedId]);

  useEffect(() => {
    loadDrafts();
  }, []);

  const activeDraft = useMemo(
    () => drafts.find((d) => d.id === selectedId) || null,
    [drafts, selectedId],
  );

  useEffect(() => {
    if (!activeDraft) return;
    setSubject(sanitizePreviewText(activeDraft.subject));
    setBody(sanitizePreviewText(activeDraft.body));
    setTone(activeDraft.tone || 'DIRECT_BUILDER');
    setFollowUpEnabled(Boolean(activeDraft.followUpEnabled));
    setFollowUpDelayDays(activeDraft.followUpDelayDays || 3);
    setFollowUpBody(sanitizePreviewText(activeDraft.followUpBody));
    setScheduleOpen(false);
  }, [activeDraft?.id, activeDraft?.updatedAt]);

  const linter = useMemo(() => lintDraftClient({ subject, body }), [subject, body]);

  const updateLocalDraft = (updated) => {
    setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
  };

  const handleSelectDraft = (id) => {
    setSelectedId(id);
    setSearchParams({ id });
    setNotice('');
    setError('');
  };

  const persistEdits = async (overrides = {}) => {
    if (!activeDraft) return null;
    setSaving(true);
    try {
      const { data } = await api.patch(`/api/outreach/${activeDraft.id}`, {
        subject,
        body,
        tone,
        followUpEnabled,
        followUpDelayDays: Number(followUpDelayDays),
        followUpBody,
        ...overrides,
      });
      updateLocalDraft(data.outreach);
      return data.outreach;
    } catch (err) {
      setError(extractApiError(err, 'Could not save draft edits.'));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerate = async ({ nextTone = tone, focusFact = '' } = {}) => {
    if (!activeDraft) return;
    setRegenerating(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.post(`/api/outreach/${activeDraft.id}/regenerate`, {
        tone: nextTone,
        focusFact,
      });
      updateLocalDraft(data.outreach);
      setTone(data.outreach.tone);
      setSubject(sanitizePreviewText(data.outreach.subject));
      setBody(sanitizePreviewText(data.outreach.body));
      setFollowUpBody(sanitizePreviewText(data.outreach.followUpBody));
      setNotice(
        focusFact
          ? `Refreshed draft emphasizing "${focusFact}".`
          : `Rewritten in ${TONES.find((t) => t.id === nextTone)?.label || 'selected'} tone.`,
      );
    } catch (err) {
      setError(extractApiError(err, 'Could not refresh this draft.'));
    } finally {
      setRegenerating(false);
    }
  };

  const handleSend = async ({ scheduled = false } = {}) => {
    if (!activeDraft) return;
    setError('');
    setNotice('');
    if (!subject.trim() || !body.trim()) {
      setError('Please include both a subject line and message before sending.');
      return;
    }

    setSending(true);
    try {
      const saved = await persistEdits();
      if (!saved) {
        setSending(false);
        return;
      }

      const payload = {};
      if (scheduled) {
        if (customScheduleTime) {
          payload.scheduledFor = new Date(customScheduleTime).toISOString();
        } else {
          payload.delayMinutes = Number(delayMinutes) || 1;
        }
      }

      const { data } = await api.post(`/api/outreach/${activeDraft.id}/send`, payload);
      updateLocalDraft(data.outreach);
      setScheduleOpen(false);
      setNotice(data.message || (scheduled ? 'Email scheduled.' : 'Email sent.'));
    } catch (err) {
      setError(extractApiError(err, 'Could not send this email right now.'));
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async () => {
    if (!activeDraft) return;
    try {
      await api.delete(`/api/outreach/${activeDraft.id}`);
      const remaining = drafts.filter((d) => d.id !== activeDraft.id);
      setDrafts(remaining);
      setSelectedId(remaining[0]?.id || '');
      setNotice('Draft removed.');
    } catch (err) {
      setError(extractApiError(err, 'Could not remove this draft.'));
    }
  };

  const isSentOrDone = activeDraft && ['SENT', 'REPLIED', 'MEETING'].includes(activeDraft.status);

  return (
    <div className="max-w-[1260px] mx-auto px-5 sm:px-8 py-8 space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] font-semibold tracking-[-0.025em] text-[#111827] dark:text-[#F3F4F6]">
            Drafting Desk
          </h1>
          <p className="mt-1 text-[14px] text-[#4B5563] dark:text-[#9CA3AF]">
            Refine your message, adjust tone, and send or schedule when ready.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/discover')}
          className="self-start sm:self-auto h-9 px-3.5 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-white dark:bg-[#12151C] hover:bg-[#F0F2F6] dark:hover:bg-[#1A1E28] text-[13.5px] font-medium text-[#111827] dark:text-[#F3F4F6] transition-colors whitespace-nowrap"
        >
          Add More Founders
        </button>
      </header>

      {loading ? (
        <div className="bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] rounded-xl p-10 text-center text-[14px] text-[#4B5563] dark:text-[#9CA3AF]">
          Loading your drafts...
        </div>
      ) : drafts.length === 0 ? (
        <div className="bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] rounded-xl px-6 py-16 text-center space-y-3">
          <EnvelopeSimple size={28} weight="regular" className="mx-auto text-[#6B7280]" />
          <h2 className="font-display text-[19px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
            Your drafting desk is clear
          </h2>
          <p className="text-[14px] text-[#4B5563] dark:text-[#9CA3AF] max-w-md mx-auto">
            Select up to 5 matched founders in Discover to generate personalized, fact-grounded emails.
          </p>
          <button
            type="button"
            onClick={() => navigate('/discover')}
            className="mt-2 h-9 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] text-white text-[13.5px] font-medium transition-colors"
          >
            Discover Founders
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <div
            role="tablist"
            aria-label="Draft recipients"
            className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-[#E2E5EC] dark:border-[#252A36]"
          >
            {drafts.map((item) => {
              const selected = item.id === activeDraft?.id;
              const badge = getStatusDisplay(item.status);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => handleSelectDraft(item.id)}
                  className={`px-3.5 py-2.5 text-left border-b-2 -mb-[5px] transition-colors whitespace-nowrap shrink-0 flex items-center gap-2.5 ${
                    selected
                      ? 'border-[#1D4ED8] dark:border-[#3B82F6] text-[#111827] dark:text-[#F3F4F6]'
                      : 'border-transparent text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6]'
                  }`}
                >
                  <span className="text-[13.5px] font-medium">
                    {item.founder?.name || 'Founder'}
                  </span>
                  <span className="text-[12px] text-[#6B7280] dark:text-[#6B7280]">
                    {item.startup?.name}
                  </span>
                  <span className={`text-[11.5px] font-medium ${badge.textClass}`}>
                    {badge.label}
                  </span>
                </button>
              );
            })}
          </div>

          {activeDraft && (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_328px] gap-6 items-start">
              <section className="bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[#E2E5EC] dark:border-[#252A36] flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <h2 className="font-display text-[17px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        {activeDraft.founder?.name}
                      </h2>
                      <span className="text-[13px] text-[#4B5563] dark:text-[#9CA3AF]">
                        {activeDraft.founder?.role} · {activeDraft.startup?.name}
                      </span>
                    </div>
                    <p className="font-mono-data text-[12px] text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
                      To: {activeDraft.intendedRecipient || activeDraft.founder?.inferredEmail}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {!isSentOrDone && (
                      <button
                        type="button"
                        onClick={() => handleRegenerate({ nextTone: tone })}
                        disabled={regenerating}
                        className="h-8 px-3 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-[#F6F7F9] dark:bg-[#1A1E28] hover:bg-[#EEF0F4] dark:hover:bg-[#252A36] text-[12.5px] font-medium text-[#111827] dark:text-[#F3F4F6] inline-flex items-center gap-1.5 transition-colors"
                      >
                        <ArrowsClockwise
                          size={13}
                          weight="regular"
                          className={regenerating ? 'animate-spin' : ''}
                        />
                        <span>{regenerating ? 'Drafting...' : 'Redraft'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => persistEdits()}
                      disabled={saving || isSentOrDone}
                      className="h-8 px-3 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-white dark:bg-[#12151C] hover:bg-[#F0F2F6] dark:hover:bg-[#1A1E28] text-[12.5px] font-medium text-[#4B5563] dark:text-[#9CA3AF] disabled:opacity-40 transition-colors"
                    >
                      {saving ? 'Saving...' : 'Save'}
                    </button>

                    <button
                      type="button"
                      onClick={handleDelete}
                      aria-label="Delete draft"
                      className="w-8 h-8 flex items-center justify-center rounded-lg text-[#6B7280] hover:text-[#B91C1C] dark:hover:text-[#FB7185] hover:bg-[#FEF2F2] dark:hover:bg-[#450A0A]/40 transition-colors"
                    >
                      <Trash size={15} weight="regular" />
                    </button>
                  </div>
                </div>

                {(notice || error) && (
                  <div className="px-6 pt-4 space-y-2">
                    {notice && (
                      <div className="px-3.5 py-2.5 rounded-lg bg-[#F0FDF4] dark:bg-[#052E16]/50 border border-[#BBF7D0] dark:border-[#166534] text-[13px] text-[#15803D] dark:text-[#86EFAC] flex items-center justify-between gap-3">
                        <span className="flex items-center gap-2">
                          <CheckCircle size={15} weight="fill" className="shrink-0" />
                          <span>{notice}</span>
                        </span>
                        {activeDraft.previewUrl && (
                          <a
                            href={activeDraft.previewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[12.5px] font-medium underline whitespace-nowrap"
                          >
                            View sent copy
                          </a>
                        )}
                      </div>
                    )}

                    {error && (
                      <div className="px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] dark:bg-[#450A0A]/50 border border-[#FECACA] dark:border-[#7F1D1D] text-[13px] text-[#B91C1C] dark:text-[#FCA5A5]">
                        {error}
                      </div>
                    )}
                  </div>
                )}

                <div className="p-6 space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="draft-subject"
                      className="text-[12px] font-medium text-[#6B7280] dark:text-[#9CA3AF]"
                    >
                      Subject
                    </label>
                    <input
                      id="draft-subject"
                      type="text"
                      value={subject}
                      disabled={isSentOrDone}
                      onChange={(e) => setSubject(e.target.value)}
                      onBlur={() => !isSentOrDone && persistEdits()}
                      placeholder="Short, concrete subject line"
                      className="w-full h-10 px-3.5 rounded-lg bg-[#F6F7F9] dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36] text-[14px] font-medium text-[#111827] dark:text-[#F3F4F6] placeholder:text-[#6B7280] focus:bg-white dark:focus:bg-[#12151C] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none disabled:opacity-60 transition-colors"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="draft-body"
                      className="text-[12px] font-medium text-[#6B7280] dark:text-[#9CA3AF]"
                    >
                      Message
                    </label>
                    <textarea
                      id="draft-body"
                      rows={11}
                      value={body}
                      disabled={isSentOrDone}
                      onChange={(e) => setBody(e.target.value)}
                      onBlur={() => !isSentOrDone && persistEdits()}
                      className="w-full p-4 rounded-lg bg-[#F6F7F9]/60 dark:bg-[#0B0D12] border border-[#E2E5EC] dark:border-[#252A36] text-[14.5px] leading-relaxed text-[#111827] dark:text-[#F3F4F6] focus:bg-white dark:focus:bg-[#12151C] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none resize-y disabled:opacity-60 transition-colors"
                    />
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-[#E2E5EC] dark:border-[#252A36] bg-[#F6F7F9]/60 dark:bg-[#0B0D12]/50 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="font-mono-data text-[12px] text-[#6B7280] dark:text-[#9CA3AF]">
                      {activeDraft.status === 'SENT' && (
                        <span>Sent {formatShortTimestamp(activeDraft.sentAt)}</span>
                      )}
                      {activeDraft.status === 'SCHEDULED' && (
                        <span className="status-amber">
                          Scheduled for {formatShortTimestamp(activeDraft.scheduledFor)}
                        </span>
                      )}
                      {activeDraft.status === 'DRAFT' && <span>Ready to send.</span>}
                    </div>

                    {!isSentOrDone && (
                      <div className="flex items-center gap-2.5 flex-wrap justify-end">
                        <button
                          type="button"
                          onClick={() => setScheduleOpen((v) => !v)}
                          className="h-9 px-3.5 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-white dark:bg-[#1A1E28] hover:bg-[#EEF0F4] dark:hover:bg-[#252A36] text-[13px] font-medium text-[#111827] dark:text-[#F3F4F6] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Clock size={14} weight="regular" />
                          <span>Schedule</span>
                        </button>

                        <button
                          type="button"
                          disabled={sending || regenerating}
                          onClick={() => handleSend({ scheduled: false })}
                          className="h-9 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-[13.5px] font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
                        >
                          <PaperPlaneTilt size={14} weight="regular" />
                          <span>{sending ? 'Sending...' : 'Send Email'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {scheduleOpen && !isSentOrDone && (
                    <div className="p-4 rounded-lg bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] flex flex-wrap items-end justify-between gap-4">
                      <div className="flex flex-wrap items-end gap-3">
                        <div className="space-y-1">
                          <label
                            htmlFor="delay-preset"
                            className="text-[12px] font-medium text-[#4B5563] dark:text-[#9CA3AF]"
                          >
                            Quick delay
                          </label>
                          <select
                            id="delay-preset"
                            value={delayMinutes}
                            onChange={(e) => {
                              setDelayMinutes(Number(e.target.value));
                              setCustomScheduleTime('');
                            }}
                            className="h-9 px-3 rounded-lg bg-[#F6F7F9] dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36] text-[13px] text-[#111827] dark:text-[#F3F4F6]"
                          >
                            <option value={1}>In 1 minute</option>
                            <option value={15}>In 15 minutes</option>
                            <option value={60}>In 1 hour</option>
                            <option value={1440}>Tomorrow morning</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor="custom-time"
                            className="text-[12px] font-medium text-[#4B5563] dark:text-[#9CA3AF]"
                          >
                            Or pick a time
                          </label>
                          <input
                            id="custom-time"
                            type="datetime-local"
                            value={customScheduleTime}
                            onChange={(e) => setCustomScheduleTime(e.target.value)}
                            className="h-9 px-3 rounded-lg bg-[#F6F7F9] dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36] text-[13px] text-[#111827] dark:text-[#F3F4F6]"
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => handleSend({ scheduled: true })}
                        className="h-9 px-4 rounded-lg bg-[#111827] hover:bg-[#1F2937] dark:bg-[#F3F4F6] dark:text-[#111827] text-white text-[13px] font-medium transition-colors whitespace-nowrap"
                      >
                        Confirm Schedule
                      </button>
                    </div>
                  )}
                </div>
              </section>

              <aside className="bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] rounded-xl divide-y divide-[#E2E5EC] dark:divide-[#252A36]">
                <div className="p-5 space-y-2.5">
                  <p className="text-[13px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Tone
                  </p>
                  <div
                    role="group"
                    aria-label="Email tone"
                    className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#F6F7F9] dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36]"
                  >
                    {TONES.map((t) => {
                      const active = tone === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={regenerating || isSentOrDone}
                          onClick={() => handleRegenerate({ nextTone: t.id })}
                          className={`h-8 rounded-md text-[12.5px] font-medium transition-colors ${
                            active
                              ? 'bg-white dark:bg-[#12151C] text-[#111827] dark:text-[#F3F4F6] shadow-xs'
                              : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6]'
                          }`}
                        >
                          {t.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-5 space-y-2.5">
                  <div>
                    <p className="text-[13px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      Shared ground
                    </p>
                    <p className="text-[12px] text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
                      Click any fact to emphasize it in the draft.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(activeDraft.usedFacts?.length > 0
                      ? activeDraft.usedFacts
                      : activeDraft.matchReasons || []
                    ).map((fact) => (
                      <button
                        key={fact}
                        type="button"
                        disabled={regenerating || isSentOrDone}
                        onClick={() => handleRegenerate({ nextTone: tone, focusFact: fact })}
                        className="px-2.5 py-1 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-[#F6F7F9] dark:bg-[#1A1E28] hover:border-[#1D4ED8] dark:hover:border-[#3B82F6] text-[12px] text-[#111827] dark:text-[#E5E7EB] text-left transition-colors disabled:opacity-50"
                      >
                        {fact}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-5 space-y-2" data-testid="deliverability-linter">
                  <p className="text-[13px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Message clarity
                  </p>
                  <div className="flex items-center justify-between text-[12.5px] font-mono-data">
                    <span
                      className={
                        linter.wordCount >= 60 && linter.wordCount <= 115
                          ? 'status-emerald font-medium'
                          : linter.wordCount > 115
                            ? 'status-amber font-medium'
                            : 'text-[#4B5563] dark:text-[#9CA3AF]'
                      }
                    >
                      {linter.wordCount} words
                      {linter.wordCount >= 60 && linter.wordCount <= 115 ? ' · Ideal' : ''}
                    </span>
                    <span className="text-[#6B7280] dark:text-[#9CA3AF]">
                      ~{linter.readingTimeSec}s read
                    </span>
                  </div>
                  {linter.flaggedBuzzwords.length > 0 ? (
                    <p className="text-[12px] status-amber flex items-center gap-1.5">
                      <WarningCircle size={14} weight="fill" className="shrink-0" />
                      <span>Avoid: {linter.flaggedBuzzwords.slice(0, 3).join(', ')}</span>
                    </p>
                  ) : (
                    <p className="text-[12px] text-[#6B7280] dark:text-[#9CA3AF]">
                      Natural, human tone — no spam triggers detected.
                    </p>
                  )}
                </div>

                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={followUpEnabled}
                        disabled={isSentOrDone}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setFollowUpEnabled(next);
                          persistEdits({ followUpEnabled: next });
                        }}
                        className="w-4 h-4 accent-[#1D4ED8] dark:accent-[#3B82F6] rounded"
                      />
                      <span className="text-[13px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        Auto follow-up
                      </span>
                    </label>

                    {followUpEnabled && (
                      <div className="flex items-center gap-1" role="group" aria-label="Follow-up delay">
                        {[3, 5, 7].map((days) => (
                          <button
                            key={days}
                            type="button"
                            disabled={isSentOrDone}
                            onClick={() => {
                              setFollowUpDelayDays(days);
                              persistEdits({ followUpDelayDays: days });
                            }}
                            className={`h-7 px-2 rounded font-mono-data text-[11.5px] transition-colors ${
                              Number(followUpDelayDays) === days
                                ? 'bg-[#1D4ED8] text-white dark:bg-[#2563EB]'
                                : 'bg-[#F6F7F9] dark:bg-[#1A1E28] text-[#4B5563] dark:text-[#9CA3AF]'
                            }`}
                          >
                            {days}d
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {followUpEnabled && (
                    <div className="space-y-2">
                      <textarea
                        rows={3}
                        aria-label="Follow-up message"
                        value={followUpBody}
                        disabled={isSentOrDone}
                        onChange={(e) => setFollowUpBody(e.target.value)}
                        onBlur={() => !isSentOrDone && persistEdits()}
                        placeholder="A short 2-sentence polite follow-up note."
                        className="w-full p-2.5 rounded-lg bg-[#F6F7F9] dark:bg-[#0B0D12] border border-[#E2E5EC] dark:border-[#252A36] text-[12.5px] leading-relaxed text-[#111827] dark:text-[#E5E7EB] focus:border-[#1D4ED8] focus:outline-none resize-none"
                      />
                      <p className="text-[11.5px] leading-relaxed text-[#6B7280] dark:text-[#9CA3AF]">
                        Cancels automatically if marked as Replied in Outreach.
                        {demoFastFollowUp ? ' (Demo preview runs follow-ups quickly.)' : ''}
                      </p>
                    </div>
                  )}
                </div>
              </aside>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

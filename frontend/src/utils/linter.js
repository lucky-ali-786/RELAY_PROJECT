import DOMPurify from 'dompurify';

const SPAM_BUZZWORDS = [
  'synergy',
  'disruptive',
  'game-changer',
  'game changer',
  'revolutionary',
  'rockstar',
  'ninja',
  'guru',
  'circle back',
  'touch base',
  'leverage',
  'paradigm',
  '10x',
  'hustle',
  'guaranteed',
  'act now',
  'limited time',
  'dear sir',
  'to whom it may concern',
];

export function sanitizePreviewText(text) {
  return DOMPurify.sanitize(String(text || ''), {
    ALLOWED_TAGS: [],
    ALLOWED_ATTR: [],
  });
}

export function lintDraftClient({ subject = '', body = '' }) {
  const cleanBody = String(body || '').trim();
  const words = cleanBody ? cleanBody.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const readingTimeSec = Math.max(5, Math.round((wordCount / 220) * 60));

  const combined = `${subject} ${cleanBody}`.toLowerCase();
  const flaggedBuzzwords = SPAM_BUZZWORDS.filter((phrase) => {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(combined);
  });

  let wordCountStatus = 'ideal';
  if (wordCount === 0) wordCountStatus = 'empty';
  else if (wordCount < 60) wordCountStatus = 'short';
  else if (wordCount > 115) wordCountStatus = 'long';

  return {
    wordCount,
    readingTimeSec,
    wordCountStatus,
    flaggedBuzzwords,
  };
}

export function formatShortTimestamp(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function getStatusDisplay(status) {
  switch (status) {
    case 'DRAFTING':
      return { label: 'Drafting...', textClass: 'status-amber' };
    case 'DRAFT':
      return { label: 'Draft', textClass: 'status-neutral' };
    case 'SCHEDULED':
      return { label: 'Scheduled', textClass: 'status-amber' };
    case 'SENT':
      return { label: 'Sent', textClass: 'status-emerald' };
    case 'REPLIED':
      return { label: 'Replied', textClass: 'status-emerald' };
    case 'MEETING':
      return { label: 'Meeting booked', textClass: 'status-emerald' };
    case 'FAILED':
      return { label: 'Needs attention', textClass: 'status-rose' };
    default:
      return { label: 'Draft', textClass: 'status-neutral' };
  }
}

export function getConfidenceDisplay(confidence) {
  switch (confidence) {
    case 'VERIFIED_MX':
      return { label: 'Verified domain', textClass: 'status-emerald' };
    case 'CATCH_ALL':
      return { label: 'Catch-all domain', textClass: 'status-amber' };
    default:
      return { label: 'Pattern inferred', textClass: 'status-neutral' };
  }
}

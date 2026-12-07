import { useEffect, useState } from 'react';
import {
  ArrowSquareOut,
  CaretDown,
  CaretRight,
  CheckCircle,
  EnvelopeSimple,
  MapPin,
  X,
} from '@phosphor-icons/react';
import { getConfidenceDisplay } from '../utils/linter.js';

function safeExternalHref(url) {
  if (!url) return '';
  try {
    const parsed = new URL(url.startsWith('http') ? url : `https://${url}`);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return '';
  } catch {
    return '';
  }
}

export default function FounderDrawer({
  founder,
  onClose,
  onDraft,
  drafting = false,
}) {
  const [rolesExpanded, setRolesExpanded] = useState(true);

  useEffect(() => {
    setRolesExpanded(true);
  }, [founder?.id]);

  useEffect(() => {
    if (!founder) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [founder, onClose]);

  if (!founder) return null;

  const { startup } = founder;
  const websiteHref = safeExternalHref(startup?.website || startup?.domain);
  const confidence = getConfidenceDisplay(founder.emailConfidence);
  const openRoles = startup?.openRoles || [];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 dark:bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`${founder.name} profile`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg h-full bg-white dark:bg-[#12151C] border-l border-[#E2E5EC] dark:border-[#252A36] flex flex-col shadow-xl"
        onClick={(e) => e.stopPropagation()}
        data-lenis-prevent
      >
        <div className="px-6 py-5 border-b border-[#E2E5EC] dark:border-[#252A36] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-baseline gap-3 flex-wrap">
              <h2 className="font-display text-[21px] font-semibold tracking-[-0.02em] text-[#111827] dark:text-[#F3F4F6]">
                {founder.name}
              </h2>
              <span className="font-mono-data text-[13px] font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                {founder.matchScore}% match
              </span>
            </div>
            <p className="mt-1 text-[14px] text-[#4B5563] dark:text-[#9CA3AF]">
              {founder.role} at{' '}
              <span className="font-medium text-[#111827] dark:text-[#F3F4F6]">
                {startup?.name}
              </span>
            </p>
            <div className="mt-2 flex items-center gap-2 text-[12.5px] text-[#6B7280] dark:text-[#9CA3AF] flex-wrap">
              <span>{startup?.sector}</span>
              <span aria-hidden="true">·</span>
              <span>{startup?.stage}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <MapPin size={13} weight="regular" />
                {founder.city || startup?.city}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close founder profile"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-[#6B7280] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6] hover:bg-[#F0F2F6] dark:hover:bg-[#1A1E28] transition-colors shrink-0"
          >
            <X size={16} weight="regular" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6" data-lenis-prevent>
          <section className="p-4 rounded-xl bg-[#F6F7F9] dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36] space-y-2.5">
            <h3 className="text-[12.5px] font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
              Shared ground
            </h3>
            <ul className="space-y-1.5">
              {(founder.matchReasons || []).map((reason) => (
                <li
                  key={reason}
                  className="text-[13.5px] text-[#111827] dark:text-[#E5E7EB] flex items-center gap-2"
                >
                  <CheckCircle
                    size={15}
                    weight="fill"
                    className="text-[#15803D] dark:text-[#34D399] shrink-0"
                  />
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                About {startup?.name}
              </h3>
              {websiteHref && (
                <a
                  href={websiteHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono-data text-[12px] text-[#1D4ED8] dark:text-[#60A5FA] hover:underline whitespace-nowrap"
                >
                  <span>{startup?.domain}</span>
                  <ArrowSquareOut size={13} weight="regular" />
                </a>
              )}
            </div>
            <p className="text-[14px] leading-relaxed text-[#4B5563] dark:text-[#9CA3AF]">
              {startup?.description}
            </p>
          </section>

          {openRoles.length > 0 && (
            <section className="pt-5 border-t border-[#E2E5EC] dark:border-[#252A36] space-y-3">
              <button
                type="button"
                onClick={() => setRolesExpanded((v) => !v)}
                aria-expanded={rolesExpanded}
                className="w-full flex items-center justify-between text-left group"
              >
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  {rolesExpanded ? (
                    <CaretDown size={13} weight="regular" />
                  ) : (
                    <CaretRight size={13} weight="regular" />
                  )}
                  <span>Open roles</span>
                </span>
                <span className="font-mono-data text-[12px] status-emerald">
                  {openRoles.length} live
                </span>
              </button>

              {rolesExpanded && (
                <div className="divide-y divide-[#E2E5EC] dark:divide-[#252A36] border border-[#E2E5EC] dark:border-[#252A36] rounded-xl bg-[#F6F7F9]/60 dark:bg-[#0B0D12]/60">
                  {openRoles.map((role) => {
                    const roleHref = safeExternalHref(role.url);
                    return (
                      <div
                        key={`${role.title}-${role.location}`}
                        className="px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-medium text-[#111827] dark:text-[#F3F4F6] truncate">
                            {role.title}
                          </p>
                          <p className="text-[12px] text-[#6B7280] dark:text-[#9CA3AF]">
                            {role.location}
                          </p>
                        </div>
                        {roleHref && (
                          <a
                            href={roleHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${role.title}`}
                            className="text-[#6B7280] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] p-1 transition-colors shrink-0"
                          >
                            <ArrowSquareOut size={15} weight="regular" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          <section className="pt-5 border-t border-[#E2E5EC] dark:border-[#252A36] space-y-3">
            <h3 className="text-[13px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
              Founder background
            </h3>
            <p className="text-[14px] leading-relaxed text-[#4B5563] dark:text-[#9CA3AF]">
              {founder.bio}
            </p>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              {founder.educationTags?.length > 0 && (
                <div>
                  <dt className="text-[12px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                    Education
                  </dt>
                  <dd className="mt-0.5 text-[13.5px] text-[#111827] dark:text-[#E5E7EB]">
                    {founder.educationTags.join(' · ')}
                  </dd>
                </div>
              )}
              {founder.pastCompanies?.length > 0 && (
                <div>
                  <dt className="text-[12px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                    Previously
                  </dt>
                  <dd className="mt-0.5 text-[13.5px] text-[#111827] dark:text-[#E5E7EB]">
                    {founder.pastCompanies.join(' · ')}
                  </dd>
                </div>
              )}
            </dl>

            {founder.interestTags?.length > 0 && (
              <p className="text-[12.5px] text-[#6B7280] dark:text-[#9CA3AF] pt-1">
                Focus areas: {founder.interestTags.join(' · ')}
              </p>
            )}
          </section>

          <section className="pt-5 border-t border-[#E2E5EC] dark:border-[#252A36] space-y-2">
            <h3 className="text-[13px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
              Direct contact
            </h3>
            <div className="px-4 py-3 rounded-xl bg-[#F6F7F9] dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36] flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <EnvelopeSimple size={15} weight="regular" className="text-[#6B7280] shrink-0" />
                <span className="font-mono-data text-[12.5px] text-[#111827] dark:text-[#F3F4F6] truncate">
                  {founder.inferredEmail}
                </span>
              </div>
              <span className={`text-[12px] font-medium whitespace-nowrap ${confidence.textClass}`}>
                {confidence.label}
              </span>
            </div>
          </section>
        </div>

        <div className="px-6 py-4 border-t border-[#E2E5EC] dark:border-[#252A36] bg-white dark:bg-[#12151C] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-white dark:bg-[#1A1E28] hover:bg-[#F0F2F6] dark:hover:bg-[#252A36] text-[13.5px] font-medium text-[#111827] dark:text-[#F3F4F6] transition-colors"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => onDraft(founder)}
            disabled={drafting}
            className="h-9 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-[13.5px] font-medium transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {drafting
              ? 'Preparing draft...'
              : founder.outreachId
                ? 'Open in Drafts'
                : 'Draft Personalised Email'}
          </button>
        </div>
      </div>
    </div>
  );
}

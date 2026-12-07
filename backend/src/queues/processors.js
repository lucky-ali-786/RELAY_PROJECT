import { config } from '../config/env.js';
import { DlqRepo, FoundersRepo, OutreachRepo, UsersRepo } from '../config/repository.js';
import { processResumePdf } from '../services/cvParserService.js';
import { sendEmailSafely } from '../services/emailService.js';
import { generateGroundedDraft } from '../services/llmService.js';
import { buildUserEmbeddingText, computeTextEmbedding, scoreFounderMatch } from '../services/matchingService.js';

export function computeFollowUpDelayMs(delayDays = 3) {
  const days = Math.max(1, Math.min(30, Number(delayDays) || 3));
  if (config.demoFastFollowUp) {
    return Math.min(90000, Math.max(20000, days * 10000));
  }
  return days * 24 * 60 * 60 * 1000;
}

export async function processCvParseJob({ userId, pdfBase64, fileName, hints = {} }) {
  const user = await UsersRepo.findById(userId);
  if (!user) throw new Error('User not found for resume extraction.');

  const buffer = Buffer.from(pdfBase64, 'base64');
  const { rawCvText, extracted } = await processResumePdf(buffer, hints);

  const mergedProfile = {
    ...user.profile,
    education: extracted.education.length > 0 ? extracted.education : user.profile?.education || [],
    pastCompanies: extracted.pastCompanies.length > 0 ? extracted.pastCompanies : user.profile?.pastCompanies || [],
    skills: extracted.skills.length > 0 ? extracted.skills : user.profile?.skills || [],
    projects: extracted.projects.length > 0 ? extracted.projects : user.profile?.projects || [],
    interests: extracted.interests.length > 0 ? extracted.interests : user.profile?.interests || [],
    city: extracted.city || user.profile?.city || '',
    targetRole: extracted.targetRole || user.profile?.targetRole || '',
    rawCvText,
    resumeFileName: fileName || 'resume.pdf',
  };

  const embedding = computeTextEmbedding(buildUserEmbeddingText(mergedProfile));
  return UsersRepo.updateById(userId, {
    profile: mergedProfile,
    embedding,
  });
}

export async function processEmailDraftJob({ outreachId, userId, tone, focusFact = '' }) {
  const [outreach, user] = await Promise.all([
    OutreachRepo.findById(outreachId),
    UsersRepo.findById(userId),
  ]);
  if (!outreach || !user) {
    throw new Error('Draft record could not be found.');
  }

  const founder = outreach.founder || (await FoundersRepo.findByIdWithStartup(outreach.founderId));
  const startup = outreach.startup || founder?.startup;
  if (!founder || !startup) {
    throw new Error('Founder details are missing for this draft.');
  }

  const scored = scoreFounderMatch(user, founder, startup);
  const effectiveTone = tone || outreach.tone || 'DIRECT_BUILDER';

  const generated = await generateGroundedDraft({
    user,
    founder,
    startup,
    matchReasons: scored.matchReasons,
    sharedFacts: scored.sharedFacts,
    tone: effectiveTone,
    focusFact,
  });

  return OutreachRepo.updateById(outreachId, {
    matchScore: scored.matchScore,
    matchReasons: scored.matchReasons,
    usedFacts: scored.sharedFacts,
    tone: effectiveTone,
    subject: generated.subject,
    body: generated.body,
    followUpBody: generated.followUpBody,
    status: 'DRAFT',
    errorMessage: '',
  });
}

export async function processEmailSendJob(
  { outreachId, userId, simulateFailure = false },
  { scheduleFollowUp } = {},
) {
  const [outreach, user] = await Promise.all([
    OutreachRepo.findById(outreachId),
    UsersRepo.findById(userId),
  ]);
  if (!outreach || !user) {
    throw new Error('This email draft is no longer available.');
  }
  if (outreach.status === 'REPLIED' || outreach.status === 'MEETING') {
    return outreach;
  }

  const intendedRecipient = outreach.founder?.inferredEmail || outreach.intendedRecipient;
  if (!intendedRecipient) {
    throw new Error('Recipient email address is missing.');
  }

  const delivery = await sendEmailSafely({
    intendedRecipient,
    userEmail: user.email,
    subject: outreach.subject,
    body: outreach.body,
    simulateFailure,
  });

  const patch = {
    status: 'SENT',
    sentAt: new Date().toISOString(),
    scheduledFor: null,
    actualRecipient: delivery.to,
    intendedRecipient: delivery.intendedRecipient,
    previewUrl: delivery.previewUrl || '',
    errorMessage: '',
    dlqRecordedAt: null,
  };

  if (outreach.followUpEnabled && outreach.followUpBody && typeof scheduleFollowUp === 'function') {
    const delayMs = computeFollowUpDelayMs(outreach.followUpDelayDays || 3);
    const jobId = await scheduleFollowUp({ outreachId, userId }, delayMs);
    patch.followUpStatus = 'SCHEDULED';
    patch.followUpJobId = String(jobId);
  } else {
    patch.followUpStatus = 'NONE';
  }

  return OutreachRepo.updateById(outreachId, patch);
}

export async function processFollowUpSendJob({ outreachId, userId }) {
  const [outreach, user] = await Promise.all([
    OutreachRepo.findById(outreachId),
    UsersRepo.findById(userId),
  ]);
  if (!outreach || !user) return null;

  if (
    outreach.status === 'REPLIED' ||
    outreach.status === 'MEETING' ||
    outreach.followUpStatus === 'CANCELLED' ||
    !outreach.followUpEnabled
  ) {
    return OutreachRepo.updateById(outreachId, {
      followUpStatus: 'CANCELLED',
    });
  }

  const intendedRecipient = outreach.founder?.inferredEmail || outreach.intendedRecipient;
  const followUpSubject = outreach.subject.startsWith('Re:')
    ? outreach.subject
    : `Re: ${outreach.subject}`;

  await sendEmailSafely({
    intendedRecipient,
    userEmail: user.email,
    subject: followUpSubject,
    body: outreach.followUpBody,
  });

  return OutreachRepo.updateById(outreachId, {
    followUpStatus: 'SENT',
    followUpSentAt: new Date().toISOString(),
  });
}

export async function recordFailedOutreach({ outreachId, error, payload }) {
  const friendlyMessage =
    error?.message && !/ECONNREFUSED|BullMQ|Redis|stack|Mongo/i.test(error.message)
      ? error.message
      : 'We could not deliver this message on the last attempt. You can review and retry anytime.';

  DlqRepo.record({
    outreachId,
    payload,
    errorMessage: friendlyMessage,
    stack: error?.stack || '',
  });

  if (outreachId) {
    await OutreachRepo.updateById(outreachId, {
      status: 'FAILED',
      errorMessage: friendlyMessage,
      dlqRecordedAt: new Date().toISOString(),
    });
  }
}

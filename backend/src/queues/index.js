import { Queue } from 'bullmq';
import { getBullMQConnectionOptions, isRedisAvailable } from '../config/redis.js';
import {
  processCvParseJob,
  processEmailDraftJob,
  processEmailSendJob,
  processFollowUpSendJob,
  recordFailedOutreach,
} from './processors.js';

export const QUEUE_NAMES = {
  CV_PARSE: 'cv-parse-queue',
  EMAIL_DRAFT: 'email-draft-queue',
  EMAIL_SEND: 'email-send-queue',
  FOLLOWUP_SEND: 'followup-send-queue',
  EMAIL_DLQ: 'email-dlq',
};

let queues = null;
const localTimers = new Map();

export function getQueues() {
  if (!isRedisAvailable()) return null;
  if (queues) return queues;

  const connection = getBullMQConnectionOptions();
  if (!connection) return null;

  queues = {
    cvParse: new Queue(QUEUE_NAMES.CV_PARSE, { connection }),
    emailDraft: new Queue(QUEUE_NAMES.EMAIL_DRAFT, { connection }),
    emailSend: new Queue(QUEUE_NAMES.EMAIL_SEND, { connection }),
    followUpSend: new Queue(QUEUE_NAMES.FOLLOWUP_SEND, { connection }),
    emailDlq: new Queue(QUEUE_NAMES.EMAIL_DLQ, { connection }),
  };
  return queues;
}

export async function enqueueCvParse(payload) {
  const q = getQueues();
  if (q) {
    const job = await q.cvParse.add('parse-cv', payload, {
      attempts: 2,
      backoff: { type: 'exponential', delay: 1500 },
    });
    const user = await processCvParseJob(payload);
    return { jobId: String(job.id), user };
  }

  const user = await processCvParseJob(payload);
  return { jobId: `local-cv-${Date.now()}`, user };
}

export async function enqueueEmailDraft(payload) {
  const q = getQueues();
  if (q) {
    const job = await q.emailDraft.add('draft-email', payload, {
      attempts: 2,
      backoff: { type: 'exponential', delay: 1500 },
    });
    return { jobId: String(job.id), queued: true };
  }

  const jobId = `local-draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  setImmediate(async () => {
    try {
      await processEmailDraftJob(payload);
    } catch (err) {
      await recordFailedOutreach({
        outreachId: payload.outreachId,
        error: err,
        payload,
      });
    }
  });
  return { jobId, queued: true };
}

export async function enqueueFollowUpSend(payload, delayMs) {
  const q = getQueues();
  if (q) {
    const job = await q.followUpSend.add('send-followup', payload, {
      delay: Math.max(0, Number(delayMs) || 0),
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
    });
    return String(job.id);
  }

  const jobId = `local-fu-${payload.outreachId}-${Date.now()}`;
  const timer = setTimeout(async () => {
    localTimers.delete(jobId);
    try {
      await processFollowUpSendJob(payload);
    } catch (err) {
      await recordFailedOutreach({
        outreachId: payload.outreachId,
        error: err,
        payload: { ...payload, kind: 'followup' },
      });
    }
  }, Math.max(1000, Number(delayMs) || 30000));

  localTimers.set(jobId, timer);
  return jobId;
}

export async function cancelScheduledFollowUp(jobId) {
  if (!jobId) return false;
  const q = getQueues();
  if (q && !String(jobId).startsWith('local-')) {
    try {
      const job = await q.followUpSend.getJob(String(jobId));
      if (job) {
        await job.remove();
        return true;
      }
    } catch {
    }
  }
  const timer = localTimers.get(String(jobId));
  if (timer) {
    clearTimeout(timer);
    localTimers.delete(String(jobId));
    return true;
  }
  return false;
}

export async function enqueueEmailSend(payload, { delayMs = 0 } = {}) {
  const q = getQueues();
  if (q) {
    const job = await q.emailSend.add('send-email', payload, {
      delay: Math.max(0, Number(delayMs) || 0),
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
    });
    return { jobId: String(job.id), immediateResult: null };
  }

  const jobId = `local-send-${payload.outreachId}-${Date.now()}`;

  if (delayMs > 0) {
    const timer = setTimeout(async () => {
      localTimers.delete(jobId);
      try {
        await processEmailSendJob(payload, { scheduleFollowUp: enqueueFollowUpSend });
      } catch (err) {
        await recordFailedOutreach({
          outreachId: payload.outreachId,
          error: err,
          payload,
        });
      }
    }, delayMs);
    localTimers.set(jobId, timer);
    return { jobId, immediateResult: null };
  }

  try {
    const updated = await processEmailSendJob(payload, { scheduleFollowUp: enqueueFollowUpSend });
    return { jobId, immediateResult: updated };
  } catch (err) {
    await recordFailedOutreach({
      outreachId: payload.outreachId,
      error: err,
      payload,
    });
    return { jobId, immediateResult: null, failed: true };
  }
}

export async function pushToDlq(entry) {
  const q = getQueues();
  if (q) {
    await q.emailDlq.add('failed-email', entry);
  }
}

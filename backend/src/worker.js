import { Worker } from 'bullmq';
import { connectDatabase } from './config/db.js';
import { connectRedis, getBullMQConnectionOptions, isRedisAvailable } from './config/redis.js';
import { QUEUE_NAMES, enqueueFollowUpSend, pushToDlq } from './queues/index.js';
import {
  processCvParseJob,
  processEmailDraftJob,
  processEmailSendJob,
  processFollowUpSendJob,
  recordFailedOutreach,
} from './queues/processors.js';

async function startWorker() {
  await connectDatabase();
  await connectRedis();

  if (!isRedisAvailable()) {
    console.error('Worker requires Redis (REDIS_URL) to run as a standalone process.');
    process.exit(1);
  }

  const connection = getBullMQConnectionOptions();

  const cvWorker = new Worker(
    QUEUE_NAMES.CV_PARSE,
    async (job) => processCvParseJob(job.data),
    { connection, concurrency: 2 },
  );

  const draftWorker = new Worker(
    QUEUE_NAMES.EMAIL_DRAFT,
    async (job) => processEmailDraftJob(job.data),
    { connection, concurrency: 2 },
  );

  const sendWorker = new Worker(
    QUEUE_NAMES.EMAIL_SEND,
    async (job) =>
      processEmailSendJob(job.data, {
        scheduleFollowUp: enqueueFollowUpSend,
      }),
    { connection, concurrency: 3 },
  );

  const followUpWorker = new Worker(
    QUEUE_NAMES.FOLLOWUP_SEND,
    async (job) => processFollowUpSendJob(job.data),
    { connection, concurrency: 3 },
  );

  const handleTerminalFailure = async (job, err) => {
    const maxAttempts = job?.opts?.attempts || 1;
    if (job && job.attemptsMade >= maxAttempts) {
      await pushToDlq({
        queue: job.queueName,
        jobId: job.id,
        payload: job.data,
        error: err?.message || 'Delivery failed',
        stack: err?.stack || '',
        failedAt: new Date().toISOString(),
      });
      await recordFailedOutreach({
        outreachId: job.data?.outreachId,
        error: err,
        payload: job.data,
      });
    }
  };

  sendWorker.on('failed', handleTerminalFailure);
  followUpWorker.on('failed', handleTerminalFailure);
  draftWorker.on('failed', handleTerminalFailure);

  console.log('Relay background worker listening on cv-parse, email-draft, email-send, and followup-send queues.');

  const shutdown = async () => {
    await Promise.all([
      cvWorker.close(),
      draftWorker.close(),
      sendWorker.close(),
      followUpWorker.close(),
    ]);
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startWorker().catch((err) => {
  console.error('Worker failed to start:', err);
  process.exit(1);
});

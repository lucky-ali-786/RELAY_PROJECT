import express from 'express';
import { z } from 'zod';
import { config } from '../config/env.js';
import { FoundersRepo, OutreachRepo } from '../config/repository.js';
import {
  requireAuth,
  sanitizeEmailBody,
  sanitizeText,
} from '../middleware/security.js';
import {
  cancelScheduledFollowUp,
  enqueueEmailDraft,
  enqueueEmailSend,
} from '../queues/index.js';
import { processEmailDraftJob } from '../queues/processors.js';
import { lintEmailDraft } from '../services/llmService.js';
import { scoreFounderMatch } from '../services/matchingService.js';
import { isRedisAvailable } from '../config/redis.js';

export function createOutreachRouter({ draftLimiter, sendLimiter }) {
  const router = express.Router();

  const DraftBatchSchema = z.object({
    founderIds: z.array(z.string().min(1)).min(1).max(5),
    tone: z.enum(['DIRECT_BUILDER', 'WARM_PEER', 'ULTRA_SHORT']).optional(),
  });

  const UpdateOutreachSchema = z.object({
    subject: z.string().max(180).optional(),
    body: z.string().max(4000).optional(),
    tone: z.enum(['DIRECT_BUILDER', 'WARM_PEER', 'ULTRA_SHORT']).optional(),
    followUpEnabled: z.boolean().optional(),
    followUpDelayDays: z.number().int().min(1).max(30).optional(),
    followUpBody: z.string().max(2000).optional(),
    status: z.enum(['DRAFT', 'SENT', 'REPLIED', 'MEETING']).optional(),
  });

  const SendOutreachSchema = z.object({
    delayMinutes: z.number().min(0).max(10080).optional(),
    scheduledFor: z.string().optional(),
  });

  function formatOutreach(o) {
    const linter = lintEmailDraft({ subject: o.subject, body: o.body });
    return {
      id: String(o._id),
      founderId: String(o.founderId),
      startupId: String(o.startupId),
      founder: o.founder
        ? {
            id: String(o.founder._id),
            name: o.founder.name,
            role: o.founder.role,
            inferredEmail: o.founder.inferredEmail,
            emailConfidence: o.founder.emailConfidence,
            city: o.founder.city,
          }
        : null,
      startup: o.startup
        ? {
            id: String(o.startup._id),
            name: o.startup.name,
            domain: o.startup.domain,
            sector: o.startup.sector,
            stage: o.startup.stage,
            city: o.startup.city,
          }
        : null,
      matchScore: o.matchScore || 0,
      matchReasons: o.matchReasons || [],
      usedFacts: o.usedFacts || [],
      tone: o.tone || 'DIRECT_BUILDER',
      subject: o.subject || '',
      body: o.body || '',
      followUpEnabled: Boolean(o.followUpEnabled),
      followUpDelayDays: o.followUpDelayDays || 3,
      followUpBody: o.followUpBody || '',
      followUpStatus: o.followUpStatus || 'NONE',
      followUpSentAt: o.followUpSentAt || null,
      status: o.status || 'DRAFT',
      sentAt: o.sentAt || null,
      scheduledFor: o.scheduledFor || null,
      actualRecipient: o.actualRecipient || '',
      intendedRecipient: o.intendedRecipient || o.founder?.inferredEmail || '',
      previewUrl: o.previewUrl || '',
      errorMessage: o.errorMessage || '',
      updatedAt: o.updatedAt,
      createdAt: o.createdAt,
      linter,
    };
  }

  function escapeCsvCell(value) {
    let str = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  router.get('/api/outreach', requireAuth, async (req, res) => {
    try {
      const items = await OutreachRepo.findByUser(req.user._id);
      return res.json({
        outreach: items.map(formatOutreach),
        safeMode: config.safeMode,
        testDeliveryTarget: config.safeMode ? config.testRecipientEmail || req.user.email : '',
      });
    } catch (err) {
      console.error('List outreach error:', err);
      return res.status(500).json({ error: 'Could not load your outreach workspace.' });
    }
  });

  router.get('/api/outreach/export', requireAuth, async (req, res) => {
    try {
      const items = await OutreachRepo.findByUser(req.user._id);
      const header = [
        'Founder',
        'Role',
        'Startup',
        'Recipient Email',
        'Subject',
        'Status',
        'Follow-Up Status',
        'Match Score',
        'Sent At',
        'Scheduled For',
      ];

      const rows = items.map((o) => [
        o.founder?.name || '',
        o.founder?.role || '',
        o.startup?.name || '',
        o.intendedRecipient || o.founder?.inferredEmail || '',
        o.subject || '',
        o.status || '',
        o.followUpStatus || 'NONE',
        `${o.matchScore || 0}%`,
        o.sentAt ? new Date(o.sentAt).toISOString() : '',
        o.scheduledFor ? new Date(o.scheduledFor).toISOString() : '',
      ]);

      const csv = [header, ...rows]
        .map((row) => row.map(escapeCsvCell).join(','))
        .join('\n');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="relay-outreach.csv"');
      return res.send(csv);
    } catch (err) {
      console.error('Export CSV error:', err);
      return res.status(500).json({ error: 'Could not export your outreach history.' });
    }
  });

  router.post('/api/outreach/draft-batch', requireAuth, draftLimiter, async (req, res) => {
    try {
      const parsed = DraftBatchSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Please select between 1 and 5 founders to draft.' });
      }

      const tone = parsed.data.tone || 'DIRECT_BUILDER';
      const createdIds = [];
      const draftTasks = [];

      for (const founderId of parsed.data.founderIds) {
        const founder = await FoundersRepo.findByIdWithStartup(founderId);
        if (!founder || !founder.startup) continue;

        const scored = scoreFounderMatch(req.user, founder, founder.startup);
        const existing = await OutreachRepo.findByUserAndFounder(req.user._id, founder._id);

        let record;
        if (existing && (existing.status === 'DRAFT' || existing.status === 'DRAFTING')) {
          record = await OutreachRepo.updateById(existing._id, {
            status: 'DRAFTING',
            tone,
            matchScore: scored.matchScore,
            matchReasons: scored.matchReasons,
            usedFacts: scored.sharedFacts,
          });
        } else if (existing) {
          createdIds.push(String(existing._id));
          continue;
        } else {
          record = await OutreachRepo.create({
            userId: req.user._id,
            founderId: founder._id,
            startupId: founder.startup._id,
            matchScore: scored.matchScore,
            matchReasons: scored.matchReasons,
            usedFacts: scored.sharedFacts,
            tone,
            status: 'DRAFTING',
            followUpEnabled: true,
            followUpDelayDays: 3,
            intendedRecipient: founder.inferredEmail,
          });
        }

        createdIds.push(String(record._id));

        if (isRedisAvailable()) {
          draftTasks.push(
            enqueueEmailDraft({
              outreachId: String(record._id),
              userId: String(req.user._id),
              tone,
            }),
          );
        } else {
          draftTasks.push(
            processEmailDraftJob({
              outreachId: String(record._id),
              userId: String(req.user._id),
              tone,
            }),
          );
        }
      }

      await Promise.all(draftTasks);

      const fresh = await Promise.all(createdIds.map((id) => OutreachRepo.findById(id)));
      return res.status(201).json({
        drafts: fresh.filter(Boolean).map(formatOutreach),
      });
    } catch (err) {
      console.error('Draft batch error:', err);
      return res.status(500).json({ error: 'Could not create email drafts right now.' });
    }
  });

  router.post('/api/outreach/:id/regenerate', requireAuth, draftLimiter, async (req, res) => {
    try {
      const existing = await OutreachRepo.findById(req.params.id);
      if (!existing || String(existing.userId) !== String(req.user._id)) {
        return res.status(404).json({ error: 'Draft not found.' });
      }

      const tone = ['DIRECT_BUILDER', 'WARM_PEER', 'ULTRA_SHORT'].includes(req.body?.tone)
        ? req.body.tone
        : existing.tone;
      const focusFact = sanitizeText(req.body?.focusFact || '', 120);

      await OutreachRepo.updateById(existing._id, { status: 'DRAFTING', tone });

      const updated = await processEmailDraftJob({
        outreachId: String(existing._id),
        userId: String(req.user._id),
        tone,
        focusFact,
      });

      return res.json({ outreach: formatOutreach(updated) });
    } catch (err) {
      console.error('Regenerate draft error:', err);
      return res.status(500).json({ error: 'Could not rewrite this draft right now.' });
    }
  });

  router.patch('/api/outreach/:id', requireAuth, async (req, res) => {
    try {
      const existing = await OutreachRepo.findById(req.params.id);
      if (!existing || String(existing.userId) !== String(req.user._id)) {
        return res.status(404).json({ error: 'Outreach item not found.' });
      }

      const parsed = UpdateOutreachSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Please check your changes and try again.' });
      }

      const data = parsed.data;
      const patch = {};

      if (data.subject !== undefined) patch.subject = sanitizeText(data.subject, 180);
      if (data.body !== undefined) patch.body = sanitizeEmailBody(data.body, 4000);
      if (data.tone !== undefined) patch.tone = data.tone;
      if (data.followUpEnabled !== undefined) patch.followUpEnabled = data.followUpEnabled;
      if (data.followUpDelayDays !== undefined) patch.followUpDelayDays = data.followUpDelayDays;
      if (data.followUpBody !== undefined) patch.followUpBody = sanitizeEmailBody(data.followUpBody, 2000);

      if (data.status !== undefined) {
        patch.status = data.status;
        if (data.status === 'REPLIED' || data.status === 'MEETING') {
          if (existing.followUpJobId) {
            await cancelScheduledFollowUp(existing.followUpJobId);
          }
          if (existing.followUpStatus === 'SCHEDULED' || existing.followUpEnabled) {
            patch.followUpStatus = 'CANCELLED';
          }
        }
      }

      const updated = await OutreachRepo.updateById(existing._id, patch);
      return res.json({ outreach: formatOutreach(updated) });
    } catch (err) {
      console.error('Update outreach error:', err);
      return res.status(500).json({ error: 'Could not save your changes.' });
    }
  });

  router.post('/api/outreach/:id/send', requireAuth, sendLimiter, async (req, res) => {
    try {
      const existing = await OutreachRepo.findById(req.params.id);
      if (!existing || String(existing.userId) !== String(req.user._id)) {
        return res.status(404).json({ error: 'Draft not found.' });
      }

      if (!existing.subject.trim() || !existing.body.trim()) {
        return res.status(400).json({ error: 'Add a subject and message before sending.' });
      }

      const parsed = SendOutreachSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Please choose a valid send time.' });
      }

      let delayMs = 0;
      if (parsed.data.delayMinutes && parsed.data.delayMinutes > 0) {
        delayMs = Math.round(parsed.data.delayMinutes * 60 * 1000);
      } else if (parsed.data.scheduledFor) {
        const target = new Date(parsed.data.scheduledFor).getTime();
        if (!Number.isNaN(target) && target > Date.now()) {
          delayMs = target - Date.now();
        }
      }

      if (delayMs > 0) {
        const scheduledFor = new Date(Date.now() + delayMs).toISOString();
        const { jobId } = await enqueueEmailSend(
          { outreachId: String(existing._id), userId: String(req.user._id) },
          { delayMs },
        );
        const updated = await OutreachRepo.updateById(existing._id, {
          status: 'SCHEDULED',
          scheduledFor,
          jobId,
          errorMessage: '',
        });
        return res.json({
          outreach: formatOutreach(updated),
          message: 'Email scheduled.',
        });
      }

      const { jobId, immediateResult } = await enqueueEmailSend(
        { outreachId: String(existing._id), userId: String(req.user._id) },
        { delayMs: 0 },
      );

      if (immediateResult) {
        return res.json({
          outreach: formatOutreach(immediateResult),
          message: 'Email sent.',
        });
      }

      const updated = await OutreachRepo.updateById(existing._id, {
        status: 'SCHEDULED',
        scheduledFor: new Date().toISOString(),
        jobId,
      });

      return res.json({
        outreach: formatOutreach(updated),
        message: 'Queued for delivery.',
      });
    } catch (err) {
      console.error('Send outreach error:', err);
      return res.status(500).json({ error: 'Could not send this email right now.' });
    }
  });

  router.post('/api/outreach/:id/retry', requireAuth, sendLimiter, async (req, res) => {
    try {
      const existing = await OutreachRepo.findById(req.params.id);
      if (!existing || String(existing.userId) !== String(req.user._id)) {
        return res.status(404).json({ error: 'Outreach item not found.' });
      }

      await OutreachRepo.updateById(existing._id, {
        status: 'SCHEDULED',
        errorMessage: '',
        dlqRecordedAt: null,
      });

      const { immediateResult } = await enqueueEmailSend(
        { outreachId: String(existing._id), userId: String(req.user._id) },
        { delayMs: 0 },
      );

      const finalDoc = immediateResult || (await OutreachRepo.findById(existing._id));
      return res.json({
        outreach: formatOutreach(finalDoc),
        message: 'Delivery retried successfully.',
      });
    } catch (err) {
      console.error('Retry outreach error:', err);
      return res.status(500).json({ error: 'Could not retry this delivery right now.' });
    }
  });

  router.delete('/api/outreach/:id', requireAuth, async (req, res) => {
    try {
      const existing = await OutreachRepo.findById(req.params.id);
      if (!existing || String(existing.userId) !== String(req.user._id)) {
        return res.status(404).json({ error: 'Draft not found.' });
      }
      if (existing.followUpJobId) {
        await cancelScheduledFollowUp(existing.followUpJobId);
      }
      await OutreachRepo.deleteById(existing._id, req.user._id);
      return res.json({ ok: true });
    } catch (err) {
      console.error('Delete outreach error:', err);
      return res.status(500).json({ error: 'Could not remove this draft.' });
    }
  });

  return router;
}

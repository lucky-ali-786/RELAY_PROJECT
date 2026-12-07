import express from 'express';
import { z } from 'zod';
import { UsersRepo } from '../config/repository.js';
import {
  pdfUpload,
  requireAuth,
  sanitizeStringArray,
  sanitizeText,
  validatePdfMagicBytes,
} from '../middleware/security.js';
import { enqueueCvParse } from '../queues/index.js';
import { buildUserEmbeddingText, computeTextEmbedding } from '../services/matchingService.js';
import { publicUser } from './auth.js';

const router = express.Router();

function sanitizeAvatarValue(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\/avatars\/[a-z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(raw)) {
    return raw;
  }
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(raw) && raw.length <= 350000) {
    return raw;
  }
  if (/^https?:\/\/.+/i.test(raw) && raw.length <= 500) {
    return raw;
  }
  return null;
}

const ProfileUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  avatar: z.string().max(350000).optional(),
  education: z.array(z.string()).max(10).optional(),
  pastCompanies: z.array(z.string()).max(12).optional(),
  skills: z.array(z.string()).max(20).optional(),
  projects: z.array(z.string()).max(8).optional(),
  interests: z.array(z.string()).max(12).optional(),
  city: z.string().max(80).optional(),
  targetRole: z.string().max(320).optional(),
  onboardingCompleted: z.boolean().optional(),
});

router.get('/api/profile', requireAuth, (req, res) => {
  return res.json({ user: publicUser(req.user) });
});

router.put('/api/profile', requireAuth, async (req, res) => {
  try {
    const parsed = ProfileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please check your profile details and try again.' });
    }

    const data = parsed.data;
    const current = req.user.profile || {};

    const updatedProfile = {
      ...current,
      education: data.education !== undefined ? sanitizeStringArray(data.education, 10) : current.education || [],
      pastCompanies: data.pastCompanies !== undefined ? sanitizeStringArray(data.pastCompanies, 12) : current.pastCompanies || [],
      skills: data.skills !== undefined ? sanitizeStringArray(data.skills, 20) : current.skills || [],
      projects: data.projects !== undefined ? sanitizeStringArray(data.projects, 8, 160) : current.projects || [],
      interests: data.interests !== undefined ? sanitizeStringArray(data.interests, 12) : current.interests || [],
      city: data.city !== undefined ? sanitizeText(data.city, 80) : current.city || '',
      targetRole: data.targetRole !== undefined ? sanitizeText(data.targetRole, 320) : current.targetRole || '',
    };

    const patch = {
      profile: updatedProfile,
      embedding: computeTextEmbedding(buildUserEmbeddingText(updatedProfile)),
    };

    if (data.name !== undefined) {
      patch.name = sanitizeText(data.name, 100) || req.user.name;
    }
    if (data.avatar !== undefined) {
      const cleanAvatar = sanitizeAvatarValue(data.avatar);
      if (cleanAvatar === null) {
        return res.status(400).json({ error: 'Please choose a valid PNG, JPEG, or WebP avatar image.' });
      }
      patch.avatar = cleanAvatar;
    }
    if (data.onboardingCompleted !== undefined) {
      patch.onboardingCompleted = data.onboardingCompleted;
    } else {
      patch.onboardingCompleted = true;
    }

    const updated = await UsersRepo.updateById(req.user._id, patch);
    return res.json({ user: publicUser(updated) });
  } catch (err) {
    console.error('Profile update error:', err);
    return res.status(500).json({ error: 'Could not save your profile right now.' });
  }
});

router.post(
  '/api/profile/resume',
  requireAuth,
  (req, res, next) => {
    pdfUpload.single('resume')(req, res, (err) => {
      if (err) {
        const msg =
          err.code === 'LIMIT_FILE_SIZE'
            ? 'Resume PDF must be 2 MB or smaller.'
            : err.message || 'Please upload a valid PDF resume.';
        return res.status(400).json({ error: msg });
      }
      return next();
    });
  },
  validatePdfMagicBytes,
  async (req, res) => {
    try {
      const hints = {
        college: sanitizeText(req.body?.college || '', 80),
        city: sanitizeText(req.body?.city || '', 60),
        targetRole: sanitizeText(req.body?.targetRole || '', 260),
      };

      const { user } = await enqueueCvParse({
        userId: req.user._id,
        pdfBase64: req.file.buffer.toString('base64'),
        fileName: sanitizeText(req.file.originalname || 'resume.pdf', 120),
        hints,
      });

      return res.json({
        user: publicUser(user),
        message: 'Resume facts extracted. Review or adjust any chips below.',
      });
    } catch (err) {
      console.error('Resume upload error:', err);
      return res.status(500).json({ error: 'Could not read that PDF. Try another export or edit your chips manually.' });
    }
  },
);

export default router;

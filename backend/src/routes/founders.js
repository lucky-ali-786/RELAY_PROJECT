import express from 'express';
import { FoundersRepo, OutreachRepo } from '../config/repository.js';
import { requireAuth, sanitizeText } from '../middleware/security.js';
import { scoreFounderMatch } from '../services/matchingService.js';

const router = express.Router();

function formatFounderItem(founder, user, outreachByFounderId) {
  const startup = founder.startup || {};
  const scored = scoreFounderMatch(user, founder, startup);
  const existingOutreach = outreachByFounderId?.get(String(founder._id)) || null;

  return {
    id: String(founder._id),
    name: founder.name,
    role: founder.role,
    bio: founder.bio,
    educationTags: founder.educationTags || [],
    pastCompanies: founder.pastCompanies || [],
    interestTags: founder.interestTags || [],
    city: founder.city || startup.city || '',
    inferredEmail: founder.inferredEmail,
    emailConfidence: founder.emailConfidence || 'PATTERN_INFERRED',
    startup: {
      id: String(startup._id || founder.startupId),
      name: startup.name || '',
      slug: startup.slug || '',
      domain: startup.domain || '',
      website: startup.website || '',
      sector: startup.sector || '',
      stage: startup.stage || '',
      city: startup.city || '',
      description: startup.description || '',
      openRoles: startup.openRoles || [],
      mxValid: Boolean(startup.mxValid),
      mailProvider: startup.mailProvider || 'unknown',
    },
    isHiring: Array.isArray(startup.openRoles) && startup.openRoles.length > 0,
    matchScore: scored.matchScore,
    matchReasons: scored.matchReasons,
    sharedFacts: scored.sharedFacts,
    outreachStatus: existingOutreach?.status || null,
    outreachId: existingOutreach ? String(existingOutreach._id) : null,
  };
}

router.get('/api/founders', requireAuth, async (req, res) => {
  try {
    const search = sanitizeText(req.query.search || '', 100).toLowerCase();
    const sector = sanitizeText(req.query.sector || '', 40);
    const city = sanitizeText(req.query.city || '', 40);
    const stage = sanitizeText(req.query.stage || '', 40);
    const hiringOnly = String(req.query.hiringOnly || '').toLowerCase() === 'true';

    const [founders, userOutreaches] = await Promise.all([
      FoundersRepo.findAllWithStartup(),
      OutreachRepo.findByUser(req.user._id),
    ]);

    const outreachByFounderId = new Map(
      userOutreaches.map((o) => [String(o.founderId), o]),
    );

    let items = founders
      .filter((f) => f.startup)
      .map((f) => formatFounderItem(f, req.user, outreachByFounderId));

    const facets = {
      sectors: [...new Set(items.map((i) => i.startup.sector).filter(Boolean))].sort(),
      cities: [...new Set(items.map((i) => i.startup.city).filter(Boolean))].sort(),
      stages: ['Seed', 'Series A', 'Growth'].filter((st) =>
        items.some((i) => i.startup.stage === st),
      ),
    };

    if (sector && sector !== 'All') {
      items = items.filter((i) => i.startup.sector.toLowerCase() === sector.toLowerCase());
    }
    if (city && city !== 'All') {
      items = items.filter(
        (i) =>
          i.startup.city.toLowerCase() === city.toLowerCase() ||
          i.city.toLowerCase() === city.toLowerCase(),
      );
    }
    if (stage && stage !== 'All') {
      items = items.filter((i) => i.startup.stage.toLowerCase() === stage.toLowerCase());
    }
    if (hiringOnly) {
      items = items.filter((i) => i.isHiring);
    }
    if (search) {
      items = items.filter((i) => {
        const hay = [
          i.name,
          i.role,
          i.startup.name,
          i.startup.sector,
          i.startup.city,
          i.startup.description,
          ...i.educationTags,
          ...i.interestTags,
          ...i.startup.openRoles.map((r) => r.title),
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(search);
      });
    }

    items.sort((a, b) => b.matchScore - a.matchScore || a.startup.name.localeCompare(b.startup.name));

    return res.json({
      total: items.length,
      founders: items,
      facets,
    });
  } catch (err) {
    console.error('Discover founders error:', err);
    return res.status(500).json({ error: 'Could not load founder matches right now.' });
  }
});

router.get('/api/founders/:id', requireAuth, async (req, res) => {
  try {
    const founder = await FoundersRepo.findByIdWithStartup(req.params.id);
    if (!founder || !founder.startup) {
      return res.status(404).json({ error: 'Founder profile not found.' });
    }
    const existing = await OutreachRepo.findByUserAndFounder(req.user._id, founder._id);
    const map = existing ? new Map([[String(founder._id), existing]]) : new Map();
    return res.json({ founder: formatFounderItem(founder, req.user, map) });
  } catch (err) {
    console.error('Founder detail error:', err);
    return res.status(500).json({ error: 'Could not load this founder profile.' });
  }
});

export default router;

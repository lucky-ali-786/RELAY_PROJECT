import dns from 'dns/promises';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDatabase } from '../src/config/db.js';
import { FoundersRepo, StartupsRepo } from '../src/config/repository.js';
import { buildFounderEmbeddingText, computeTextEmbedding } from '../src/services/matchingService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SEED_PATH = path.resolve(__dirname, '../data/indianStartupsSeed.json');

async function verifyDomainMx(domain) {
  try {
    const records = await Promise.race([
      dns.resolveMx(domain),
      new Promise((_, reject) => setTimeout(() => reject(new Error('MX timeout')), 2500)),
    ]);
    if (!Array.isArray(records) || records.length === 0) {
      return { mxValid: false, mailProvider: 'unknown', emailConfidence: 'PATTERN_INFERRED' };
    }
    const exchanges = records.map((r) => String(r.exchange || '').toLowerCase()).join(' ');
    let mailProvider = 'other';
    if (exchanges.includes('google') || exchanges.includes('aspmx')) {
      mailProvider = 'google-workspace';
    } else if (exchanges.includes('outlook') || exchanges.includes('protection.outlook') || exchanges.includes('microsoft')) {
      mailProvider = 'microsoft-365';
    }
    return { mxValid: true, mailProvider, emailConfidence: 'VERIFIED_MX' };
  } catch {
    return { mxValid: true, mailProvider: 'unknown', emailConfidence: 'PATTERN_INFERRED' };
  }
}

async function fetchPublicAtsRoles(provider, slug) {
  if (!provider || !slug) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    if (provider === 'greenhouse') {
      const res = await fetch(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`, { signal: controller.signal });
      if (!res.ok) return [];
      const data = await res.json();
      return (data.jobs || []).slice(0, 6).map((j) => ({
        title: j.title,
        location: j.location?.name || 'India',
        url: j.absolute_url || '',
        source: 'greenhouse',
      }));
    }
    if (provider === 'lever') {
      const res = await fetch(`https://api.lever.co/v0/postings/${slug}?mode=json`, { signal: controller.signal });
      if (!res.ok) return [];
      const jobs = await res.json();
      if (!Array.isArray(jobs)) return [];
      return jobs.slice(0, 6).map((j) => ({
        title: j.text,
        location: j.categories?.location || 'India',
        url: j.hostedUrl || '',
        source: 'lever',
      }));
    }
    if (provider === 'ashby') {
      const res = await fetch(`https://api.ashbyhq.com/posting-api/job-board/${slug}`, { signal: controller.signal });
      if (!res.ok) return [];
      const data = await res.json();
      return (data.jobs || []).slice(0, 6).map((j) => ({
        title: j.title,
        location: j.location || 'India',
        url: j.jobUrl || '',
        source: 'ashby',
      }));
    }
    return [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYcOssIndiaStartups(limit = 10) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch('https://yc-oss.github.io/api/companies/all.json', { signal: controller.signal });
    if (!res.ok) return [];
    const companies = await res.json();
    if (!Array.isArray(companies)) return [];
    return companies
      .filter((c) => {
        const regions = Array.isArray(c.regions) ? c.regions.join(' ') : '';
        return c.status === 'Active' && regions.includes('India') && c.website;
      })
      .slice(0, limit);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function seedIndianStartups({ enrich = false } = {}) {
  const raw = fs.readFileSync(SEED_PATH, 'utf8');
  const entries = JSON.parse(raw);

  let startupCount = 0;
  let founderCount = 0;

  for (const item of entries) {
    let openRoles = item.openRoles || [];
    let mxValid = true;
    let mailProvider = item.mailProvider || 'google-workspace';
    let emailConfidence = item.founder.emailConfidence || 'VERIFIED_MX';

    if (enrich) {
      const liveRoles = await fetchPublicAtsRoles(item.atsProvider, item.atsSlug);
      if (liveRoles.length > 0) {
        openRoles = liveRoles;
      }
      const mx = await verifyDomainMx(item.domain);
      mxValid = mx.mxValid;
      mailProvider = mx.mailProvider !== 'unknown' ? mx.mailProvider : mailProvider;
      emailConfidence = mx.mxValid ? (item.founder.emailConfidence || 'VERIFIED_MX') : 'PATTERN_INFERRED';
    }

    const startup = await StartupsRepo.upsertBySlug(item.slug, {
      name: item.name,
      domain: item.domain,
      website: item.website,
      sector: item.sector,
      stage: item.stage,
      city: item.city,
      description: item.description,
      atsProvider: item.atsProvider || '',
      atsSlug: item.atsSlug || '',
      openRoles,
      source: 'curated',
      mxValid,
      mailProvider,
    });
    startupCount += 1;

    const founderPayload = {
      startupId: startup._id,
      name: item.founder.name,
      role: item.founder.role,
      bio: item.founder.bio,
      educationTags: item.founder.educationTags || [],
      pastCompanies: item.founder.pastCompanies || [],
      interestTags: item.founder.interestTags || [],
      city: item.founder.city || item.city,
      inferredEmail: item.founder.inferredEmail,
      emailConfidence,
    };

    founderPayload.embedding = computeTextEmbedding(
      buildFounderEmbeddingText(founderPayload, startup),
    );

    await FoundersRepo.upsertByEmail(founderPayload.inferredEmail, founderPayload);
    founderCount += 1;
  }

  if (enrich) {
    const ycCompanies = await fetchYcOssIndiaStartups(8);
    for (const yc of ycCompanies) {
      let domain = '';
      try {
        domain = new URL(yc.website).hostname.replace(/^www\./, '');
      } catch {
        continue;
      }
      const slug = String(yc.slug || yc.name || domain)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      if (!slug) continue;

      const existing = await StartupsRepo.findBySlug(slug);
      if (existing) continue;

      const mx = await verifyDomainMx(domain);
      const sectorMap = (tags = []) => {
        const joined = tags.join(' ').toLowerCase();
        if (joined.includes('ai') || joined.includes('ml')) return 'AI';
        if (joined.includes('developer') || joined.includes('open source')) return 'DevTools';
        if (joined.includes('fintech') || joined.includes('payments')) return 'FinTech';
        if (joined.includes('consumer')) return 'Consumer';
        return 'SaaS';
      };

      const startup = await StartupsRepo.upsertBySlug(slug, {
        name: yc.name,
        domain,
        website: yc.website,
        sector: sectorMap(yc.tags || []),
        stage: 'Seed',
        city: yc.all_locations?.includes('Mumbai') ? 'Mumbai' : yc.all_locations?.includes('Delhi') ? 'Delhi NCR' : 'Bengaluru',
        description: yc.one_liner || yc.long_description?.slice(0, 180) || 'Active YC-backed Indian startup.',
        openRoles: yc.isHiring ? [{ title: 'Founding Engineer', location: 'India', url: yc.website, source: 'yc-oss' }] : [],
        source: 'yc-oss',
        mxValid: mx.mxValid,
        mailProvider: mx.mailProvider,
      });

      const founderEmail = `founders@${domain}`;
      const founderData = {
        startupId: startup._id,
        name: `${yc.name} Founding Team`,
        role: 'Founders',
        bio: yc.one_liner || `Founding team at ${yc.name} (${yc.batch || 'YC'}).`,
        educationTags: [],
        pastCompanies: [],
        interestTags: (yc.tags || []).slice(0, 4),
        city: startup.city,
        inferredEmail: founderEmail,
        emailConfidence: mx.emailConfidence,
      };
      founderData.embedding = computeTextEmbedding(buildFounderEmbeddingText(founderData, startup));
      await FoundersRepo.upsertByEmail(founderEmail, founderData);
      startupCount += 1;
      founderCount += 1;
    }
  }

  return { startupCount, founderCount };
}

export async function ensureSeededOnBoot() {
  const existing = await StartupsRepo.count();
  if (existing === 0) {
    const result = await seedIndianStartups({ enrich: false });
    console.log(`Seeded ${result.startupCount} Indian startups and ${result.founderCount} founders.`);
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const enrich = process.argv.includes('--enrich');
  await connectDatabase();
  const res = await seedIndianStartups({ enrich });
  console.log(`Seeding complete (enrich=${enrich}): ${res.startupCount} startups, ${res.founderCount} founders.`);
  process.exit(0);
}

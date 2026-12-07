const VECTOR_DIM = 384;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'your', 'have',
  'are', 'was', 'were', 'been', 'being', 'will', 'about', 'building', 'build',
  'team', 'india', 'indian', 'startup', 'company', 'looking', 'role', 'work',
  'experience', 'using', 'based', 'across', 'focused', 'helping', 'platform',
]);

function normalizeToken(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text) {
  const clean = normalizeToken(text);
  if (!clean) return [];
  const words = clean.split(' ').filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  const tokens = [...words];
  for (let i = 0; i < words.length - 1; i += 1) {
    tokens.push(`${words[i]} ${words[i + 1]}`);
  }
  return tokens;
}

function hashToken(token, seed = 31) {
  let hash = 2166136261 ^ seed;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function computeTextEmbedding(text) {
  const vec = new Float64Array(VECTOR_DIM);
  const tokens = tokenize(text);
  if (tokens.length === 0) return Array.from(vec);

  for (const token of tokens) {
    const idx1 = hashToken(token, 17) % VECTOR_DIM;
    const idx2 = hashToken(token, 53) % VECTOR_DIM;
    const sign = hashToken(token, 97) % 2 === 0 ? 1 : -1;
    const weight = token.includes(' ') ? 1.4 : 1.0;
    vec[idx1] += weight;
    vec[idx2] += sign * weight * 0.65;
  }

  let norm = 0;
  for (let i = 0; i < VECTOR_DIM; i += 1) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm) || 1;

  const out = new Array(VECTOR_DIM);
  for (let i = 0; i < VECTOR_DIM; i += 1) {
    out[i] = Number((vec[i] / norm).toFixed(5));
  }
  return out;
}

export function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    const a = vecA[i] || 0;
    const b = vecB[i] || 0;
    dot += a * b;
    magA += a * a;
    magB += b * b;
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  if (!denom) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

export function buildUserEmbeddingText(profile = {}) {
  return [
    ...(profile.education || []),
    ...(profile.pastCompanies || []),
    ...(profile.skills || []),
    ...(profile.projects || []),
    ...(profile.interests || []),
    profile.city || '',
    profile.targetRole || '',
  ].join(' ');
}

export function buildFounderEmbeddingText(founder = {}, startup = {}) {
  const roleTitles = (startup?.openRoles || []).map((r) => r.title);
  return [
    founder.name || '',
    founder.role || '',
    founder.bio || '',
    ...(founder.educationTags || []),
    ...(founder.pastCompanies || []),
    ...(founder.interestTags || []),
    founder.city || '',
    startup?.name || '',
    startup?.sector || '',
    startup?.stage || '',
    startup?.city || '',
    startup?.description || '',
    ...roleTitles,
  ].join(' ');
}

function normalizeCity(city) {
  const c = normalizeToken(city);
  if (!c) return '';
  if (c.includes('bangalore') || c.includes('bengaluru')) return 'bengaluru';
  if (c.includes('delhi') || c.includes('gurugram') || c.includes('gurgaon') || c.includes('noida') || c.includes('ncr')) return 'delhi ncr';
  if (c.includes('mumbai') || c.includes('navi mumbai')) return 'mumbai';
  if (c.includes('hyderabad')) return 'hyderabad';
  if (c.includes('chennai')) return 'chennai';
  if (c.includes('pune')) return 'pune';
  if (c.includes('remote')) return 'remote';
  return c;
}

function findCollegeOverlap(userEdu = [], founderEdu = []) {
  for (const ue of userEdu) {
    const uNorm = normalizeToken(ue);
    if (!uNorm) continue;
    for (const fe of founderEdu) {
      const fNorm = normalizeToken(fe);
      if (!fNorm) continue;
      if (uNorm === fNorm || uNorm.includes(fNorm) || fNorm.includes(uNorm)) {
        return fe;
      }
      const campuses = ['iit bombay', 'iit delhi', 'iit madras', 'iit kanpur', 'iit kharagpur', 'iit roorkee', 'iit guwahati', 'iit bhu', 'bits pilani', 'iiit hyderabad', 'nit surathkal', 'nit trichy', 'nit warangal', 'iim ahmedabad', 'iim bangalore', 'stanford', 'vit', 'dtu', 'nsut'];
      for (const campus of campuses) {
        if (uNorm.includes(campus) && fNorm.includes(campus)) {
          return fe;
        }
      }
    }
  }
  return null;
}

function findPastCompanyOverlap(userCompanies = [], founderCompanies = []) {
  for (const uc of userCompanies) {
    const uNorm = normalizeToken(uc);
    if (!uNorm) continue;
    for (const fc of founderCompanies) {
      const fNorm = normalizeToken(fc);
      if (!fNorm) continue;
      if (uNorm === fNorm || uNorm.includes(fNorm) || fNorm.includes(uNorm)) {
        return fc;
      }
    }
  }
  return null;
}

export function scoreFounderMatch(user, founder, startup) {
  const profile = user?.profile || {};
  const matchReasons = [];
  const sharedFacts = [];

  let hardScore = 0;
  const collegeMatch = findCollegeOverlap(profile.education, founder.educationTags);
  if (collegeMatch) {
    hardScore += 28;
    matchReasons.push(`Same alma mater: ${collegeMatch}`);
    sharedFacts.push(`Alma mater: ${collegeMatch}`);
  } else {
    const companyMatch = findPastCompanyOverlap(profile.pastCompanies, founder.pastCompanies);
    if (companyMatch) {
      hardScore += 16;
      matchReasons.push(`Shared background: ${companyMatch}`);
      sharedFacts.push(`Past company: ${companyMatch}`);
    }
  }

  const userSignals = [
    ...(profile.skills || []),
    ...(profile.interests || []),
    ...(profile.projects || []),
    profile.targetRole || '',
  ];
  const userCorpus = normalizeToken(userSignals.join(' '));
  const founderInterests = founder.interestTags || [];
  const matchedInterests = [];

  for (const interest of founderInterests) {
    const iNorm = normalizeToken(interest);
    if (!iNorm) continue;
    const words = iNorm.split(' ').filter((w) => w.length >= 2);
    const hasMatch =
      userCorpus.includes(iNorm) ||
      words.some((w) => w.length >= 3 && userCorpus.includes(w));
    if (hasMatch) {
      matchedInterests.push(interest);
    }
  }

  const sectorNorm = normalizeToken(startup?.sector || '');
  const sectorMatched = sectorNorm && userCorpus.includes(sectorNorm);

  const openRoles = startup?.openRoles || [];
  let matchedRole = null;
  for (const role of openRoles) {
    const rNorm = normalizeToken(role.title);
    const targetNorm = normalizeToken(profile.targetRole || '');
    const skillMatch = (profile.skills || []).some((s) => {
      const sn = normalizeToken(s);
      return sn.length >= 2 && (rNorm.includes(sn) || normalizeToken(startup?.description || '').includes(sn));
    });
    const roleWords = ['backend', 'frontend', 'full stack', 'fullstack', 'ml', 'ai', 'systems', 'infra', 'product', 'intern', 'founding', 'engineer', 'data', 'security', 'mobile'];
    const targetRoleOverlap = roleWords.some((kw) => targetNorm.includes(kw) && rNorm.includes(kw));
    if (targetRoleOverlap || skillMatch) {
      matchedRole = role.title;
      break;
    }
  }

  let domainPoints = 0;
  if (matchedInterests.length > 0) {
    domainPoints += Math.min(16, 9 + matchedInterests.length * 4);
    matchReasons.push(`Shared focus: ${matchedInterests[0]}`);
    sharedFacts.push(`Focus area: ${matchedInterests[0]}`);
    if (matchedInterests.length > 1) {
      sharedFacts.push(`Focus area: ${matchedInterests[1]}`);
    }
  } else if (sectorMatched) {
    domainPoints += 10;
    matchReasons.push(`Sector fit: ${startup.sector}`);
    sharedFacts.push(`Sector: ${startup.sector}`);
  }

  if (matchedRole) {
    domainPoints = Math.min(22, domainPoints + 8);
    matchReasons.push(`Hiring: ${matchedRole}`);
    sharedFacts.push(`Open role: ${matchedRole}`);
  } else if (openRoles.length > 0 && domainPoints < 22) {
    domainPoints = Math.min(22, domainPoints + 4);
    if (matchReasons.length < 2) {
      matchReasons.push(`Hiring: ${openRoles[0].title}`);
    }
    sharedFacts.push(`Open role: ${openRoles[0].title}`);
  }
  hardScore += Math.min(22, domainPoints);

  const userCity = normalizeCity(profile.city);
  const founderCity = normalizeCity(founder.city || startup?.city);
  if (userCity && founderCity && (userCity === founderCity || userCity === 'remote')) {
    hardScore += 10;
    const displayCity = founder.city || startup?.city || profile.city;
    if (matchReasons.length < 3) {
      matchReasons.push(`Same hub: ${displayCity}`);
    }
    sharedFacts.push(`Hub: ${displayCity}`);
  }

  const userVec = Array.isArray(user?.embedding) && user.embedding.length === VECTOR_DIM
    ? user.embedding
    : computeTextEmbedding(buildUserEmbeddingText(profile));
  const founderVec = Array.isArray(founder?.embedding) && founder.embedding.length === VECTOR_DIM
    ? founder.embedding
    : computeTextEmbedding(buildFounderEmbeddingText(founder, startup));

  const sim = cosineSimilarity(userVec, founderVec);
  const semanticPoints = Math.round(Math.min(40, Math.sqrt(sim) * 44));

  const rawTotal = hardScore + semanticPoints;
  const matchScore = Math.max(38, Math.min(99, Math.round(rawTotal + 12)));

  if (matchReasons.length === 0) {
    if (openRoles.length > 0) {
      matchReasons.push(`Hiring: ${openRoles[0].title}`);
    } else if (founderInterests.length > 0) {
      matchReasons.push(`Building in ${founderInterests[0]}`);
    } else {
      matchReasons.push(`${startup?.stage || 'Early-stage'} ${startup?.sector || 'Tech'} team`);
    }
  }

  if (sharedFacts.length === 0) {
    sharedFacts.push(`${startup?.name || 'Startup'} (${startup?.sector || 'Tech'})`);
    if (profile.skills?.[0]) sharedFacts.push(`Your skill: ${profile.skills[0]}`);
  }

  return {
    matchScore,
    matchReasons: matchReasons.slice(0, 3),
    sharedFacts: sharedFacts.slice(0, 5),
    breakdown: {
      hardScore,
      semanticPoints,
    },
  };
}

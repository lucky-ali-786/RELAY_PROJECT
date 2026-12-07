import { config } from '../config/env.js';
import { sanitizeEmailBody, sanitizeStringArray, sanitizeText } from '../middleware/security.js';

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

export function lintEmailDraft({ subject = '', body = '' }) {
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

  const tips = [];
  if (wordCount > 115) {
    tips.push('Trim to under 115 words for higher founder reply rates.');
  } else if (wordCount > 0 && wordCount < 60) {
    tips.push('Consider adding one concrete project detail or shared context.');
  }
  if (flaggedBuzzwords.length > 0) {
    tips.push(`Avoid generic phrases: ${flaggedBuzzwords.slice(0, 3).join(', ')}.`);
  }
  if (String(subject || '').trim().length > 65) {
    tips.push('Keep the subject line under 60 characters so it does not truncate on mobile.');
  }

  return {
    wordCount,
    readingTimeSec,
    wordCountStatus,
    flaggedBuzzwords,
    tips,
  };
}

function parseJsonLoose(text) {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

async function callOllamaJson({ systemPrompt, userPrompt }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${config.ollamaBaseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: config.ollamaModel,
        temperature: 0.3,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!res.ok) return null;
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content || '';
    return parseJsonLoose(content);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export function extractFactsDeterministic(rawText = '', hints = {}) {
  const text = String(rawText || '');
  const lower = text.toLowerCase();

  const knownColleges = [
    'IIT Bombay', 'IIT Delhi', 'IIT Madras', 'IIT Kanpur', 'IIT Kharagpur',
    'IIT Roorkee', 'IIT Guwahati', 'IIT BHU', 'BITS Pilani', 'IIIT Hyderabad',
    'NIT Surathkal', 'NIT Trichy', 'NIT Warangal', 'DTU', 'NSUT', 'VIT Vellore',
    'SRM', 'RVCE Bengaluru', 'PES University', 'IIM Ahmedabad', 'IIM Bangalore',
    'Manipal Institute of Technology', 'COEP', 'Jadavpur University', 'IIIT Bangalore',
  ];
  const education = [];
  if (hints.college) education.push(hints.college);
  for (const col of knownColleges) {
    if (lower.includes(col.toLowerCase())) education.push(col);
  }

  const knownCompanies = [
    'Razorpay', 'Zerodha', 'Flipkart', 'Swiggy', 'Zomato', 'Postman', 'BrowserStack',
    'Atlassian', 'Google', 'Microsoft', 'Amazon', 'Uber', 'CRED', 'Groww', 'PhonePe',
    'Meesho', 'Freshworks', 'Hasura', 'Goldman Sachs', 'Sprinklr', 'Intuit', 'Oracle',
    'Adobe', 'DE Shaw', 'Tower Research', 'Stripe', 'Nutanix', 'Rubrik', 'Cohesity',
  ];
  const pastCompanies = [];
  for (const comp of knownCompanies) {
    if (new RegExp(`\\b${comp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)) {
      pastCompanies.push(comp);
    }
  }

  const knownSkills = [
    'Node.js', 'React', 'Python', 'Go', 'Rust', 'C++', 'Java', 'TypeScript', 'JavaScript',
    'PostgreSQL', 'MongoDB', 'Redis', 'Kafka', 'Docker', 'Kubernetes', 'AWS', 'GraphQL',
    'PyTorch', 'LLMs', 'Distributed Systems', 'Next.js', 'FastAPI', 'Express', 'System Design',
    'SQL', 'gRPC', 'Microservices', 'Linux', 'Git', 'Tailwind CSS',
  ];
  const skills = [];
  for (const skill of knownSkills) {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(text)) {
      skills.push(skill);
    }
  }

  const knownInterests = [
    'Distributed Systems', 'AI Infrastructure', 'Developer Tools', 'FinTech', 'Payments',
    'Observability', 'Open Source', 'LLMs', 'Voice AI', 'SaaS', 'Backend Engineering',
    'Product Engineering', 'Security', 'Data Engineering', 'Cloud Native',
  ];
  const interests = [];
  for (const interest of knownInterests) {
    if (lower.includes(interest.toLowerCase())) {
      interests.push(interest);
    }
  }

  const projects = [];
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l.length > 14 && l.length < 110);
  for (const line of lines) {
    if (/built|created|engineered|designed|developed|shipped|project/i.test(line)) {
      const cleanLine = line.replace(/^[-•*]\s*/, '').slice(0, 95);
      projects.push(cleanLine);
      if (projects.length >= 3) break;
    }
  }

  const city = hints.city || (
    lower.includes('bengaluru') || lower.includes('bangalore') ? 'Bengaluru' :
    lower.includes('delhi') || lower.includes('gurugram') || lower.includes('noida') ? 'Delhi NCR' :
    lower.includes('mumbai') ? 'Mumbai' :
    lower.includes('hyderabad') ? 'Hyderabad' :
    lower.includes('pune') ? 'Pune' :
    lower.includes('chennai') ? 'Chennai' : 'Bengaluru'
  );

  return {
    education: sanitizeStringArray(education, 6),
    pastCompanies: sanitizeStringArray(pastCompanies, 8),
    skills: sanitizeStringArray(skills, 14),
    projects: sanitizeStringArray(projects, 5, 120),
    interests: sanitizeStringArray(interests, 8),
    city: sanitizeText(city, 60),
    targetRole: sanitizeText(hints.targetRole || '', 240),
  };
}

export async function extractFactsFromResume(rawText, hints = {}) {
  const deterministic = extractFactsDeterministic(rawText, hints);
  if (!rawText || rawText.trim().length < 30) {
    return deterministic;
  }

  const systemPrompt = [
    'You extract structured career facts from a resume for an outreach workspace.',
    'Return ONLY valid JSON with keys: education (string[]), pastCompanies (string[]), skills (string[]), projects (string[]), interests (string[]), city (string), targetRole (string).',
    'Never invent facts not present in the resume or hints. Keep each item short (2-8 words).',
  ].join(' ');

  const userPrompt = JSON.stringify({
    hints,
    resumeText: rawText.slice(0, 5000),
  });

  const aiResult = await callOllamaJson({ systemPrompt, userPrompt });
  if (!aiResult) return deterministic;

  return {
    education: sanitizeStringArray([...(aiResult.education || []), ...deterministic.education], 6),
    pastCompanies: sanitizeStringArray([...(aiResult.pastCompanies || []), ...deterministic.pastCompanies], 8),
    skills: sanitizeStringArray([...(aiResult.skills || []), ...deterministic.skills], 14),
    projects: sanitizeStringArray([...(aiResult.projects || []), ...deterministic.projects], 5, 120),
    interests: sanitizeStringArray([...(aiResult.interests || []), ...deterministic.interests], 8),
    city: sanitizeText(hints.city || aiResult.city || deterministic.city, 60),
    targetRole: sanitizeText(hints.targetRole || aiResult.targetRole || deterministic.targetRole, 240),
  };
}

function buildDeterministicDraft({ user, founder, startup, matchReasons, tone, focusFact }) {
  const profile = user?.profile || {};
  const firstName = (founder?.name || 'there').split(' ')[0];
  const senderFirst = (user?.name || 'Builder').split(' ')[0];
  const startupName = startup?.name || 'your team';
  const topRole = startup?.openRoles?.[0]?.title || '';
  const topSkill = profile.skills?.slice(0, 2).join(' and ') || 'backend systems';
  const topProject = profile.projects?.[0] || '';
  const college = profile.education?.[0] || '';
  const sharedCollege = matchReasons.find((r) => r.toLowerCase().includes('alma mater'));
  const sharedFocus = focusFact || matchReasons.find((r) => r.toLowerCase().includes('shared focus')) || matchReasons[0] || '';

  const introAnchor = sharedCollege && !focusFact
    ? `Fellow ${college || 'alum'} here — been following what you're building at ${startupName}.`
    : sharedFocus
      ? `Been following ${startupName}'s work around ${sharedFocus.replace(/^[^:]+:\s*/, '')}.`
      : `Been following what you and the team are shipping at ${startupName}.`;

  const roleLine = topRole
    ? `Saw you're hiring for ${topRole} and wanted to reach out directly.`
    : profile.targetRole
      ? `${profile.targetRole.replace(/\.$/, '')}.`
      : `I'd love to contribute on the engineering side.`;

  const proofLine = topProject
    ? `Recently I ${topProject.charAt(0).toLowerCase()}${topProject.slice(1).replace(/\.$/, '')} using ${topSkill}.`
    : `My recent work has focused on ${topSkill}${profile.pastCompanies?.[0] ? ` (previously at ${profile.pastCompanies[0]})` : ''}.`;

  if (tone === 'ULTRA_SHORT') {
    const subject = topRole ? `${topRole} at ${startupName}` : `Quick note on ${startupName}`;
    const body = [
      `Hi ${firstName},`,
      '',
      `${introAnchor} ${proofLine}`,
      '',
      `${roleLine} Open to a quick 10-minute chat this week?`,
      '',
      `Best,`,
      senderFirst,
    ].join('\n');

    const followUpBody = `Hi ${firstName}, just floating this back to the top in case it got buried. Happy to share a short code sample or project write-up if helpful for ${startupName}.`;
    return { subject, body, followUpBody };
  }

  if (tone === 'WARM_PEER') {
    const subject = sharedCollege
      ? `${college} alum — quick note on ${startupName}`
      : `Admirer of ${startupName}'s work`;
    const body = [
      `Hi ${firstName},`,
      '',
      `Hope your week in ${founder?.city || startup?.city || 'Bengaluru'} is going well. ${introAnchor}`,
      '',
      `${proofLine} ${roleLine}`,
      '',
      `Would love to hear how you're thinking about the roadmap this quarter and see if I could be useful to the team. No rush at all — even a brief reply works.`,
      '',
      `Warm regards,`,
      user?.name || senderFirst,
    ].join('\n');

    const followUpBody = `Hi ${firstName}, wanted to gently follow up on my note from earlier this week. Still really keen on what ${startupName} is building — happy to work around your schedule if you have 10 minutes.`;
    return { subject, body, followUpBody };
  }

  const subject = topRole
    ? `${topRole} — ${profile.skills?.[0] || 'Engineering'} builder`
    : `${startupName} — ${sharedFocus.replace(/^[^:]+:\s*/, '').slice(0, 32) || 'quick note'}`;
  const body = [
    `Hi ${firstName},`,
    '',
    `${introAnchor}`,
    '',
    `${proofLine} ${roleLine}`,
    '',
    `If you're open to it, I'd be glad to send over a 2-minute walkthrough of what I've shipped or hop on a short call this week.`,
    '',
    `Best,`,
    user?.name || senderFirst,
  ].join('\n');

  const followUpBody = `Hi ${firstName}, following up briefly on my note about ${startupName}. If now isn't the right time, no worries at all — happy to stay in touch as the team grows.`;

  return { subject, body, followUpBody };
}

export async function generateGroundedDraft({
  user,
  founder,
  startup,
  matchReasons = [],
  sharedFacts = [],
  tone = 'DIRECT_BUILDER',
  focusFact = '',
}) {
  const toneGuide = {
    DIRECT_BUILDER: 'Direct, builder-to-builder, crisp and concrete, zero fluff, respectful of founder time.',
    WARM_PEER: 'Warm, thoughtful, conversational peer tone without sounding sycophantic.',
    ULTRA_SHORT: 'Ultra-short (45-65 words max), punchy, easy to read on a phone in 12 seconds.',
  };

  const fallback = buildDeterministicDraft({ user, founder, startup, matchReasons, tone, focusFact });

  const systemPrompt = [
    'You write grounded, high-trust cold emails to Indian startup founders.',
    'STRICT RULES:',
    '1. ONLY reference facts explicitly provided in the JSON input (user profile, founder bio, startup description, open roles, shared facts). Never invent employers, colleges, metrics, or mutual friends.',
    '2. Keep the main email body strictly under 105 words (under 65 words for ULTRA_SHORT).',
    '3. Avoid corporate fluff and spam buzzwords (no "synergy", "disruptive", "rockstar", "10x", "hope this finds you well").',
    '4. Also generate a polite 2-sentence followUpBody.',
    '5. Return ONLY valid JSON with keys: subject (string), body (string), followUpBody (string).',
  ].join('\n');

  const userPrompt = JSON.stringify({
    tone,
    toneInstruction: toneGuide[tone] || toneGuide.DIRECT_BUILDER,
    emphasizedFact: focusFact || null,
    sender: {
      name: user?.name,
      education: user?.profile?.education || [],
      pastCompanies: user?.profile?.pastCompanies || [],
      skills: user?.profile?.skills || [],
      projects: user?.profile?.projects || [],
      city: user?.profile?.city || '',
      targetRole: user?.profile?.targetRole || '',
    },
    founder: {
      name: founder?.name,
      role: founder?.role,
      bio: founder?.bio,
      educationTags: founder?.educationTags || [],
      interestTags: founder?.interestTags || [],
      city: founder?.city,
    },
    startup: {
      name: startup?.name,
      sector: startup?.sector,
      stage: startup?.stage,
      city: startup?.city,
      description: startup?.description,
      openRoles: (startup?.openRoles || []).slice(0, 3).map((r) => r.title),
    },
    matchReasons,
    sharedFacts,
  });

  const aiResult = await callOllamaJson({ systemPrompt, userPrompt });
  if (!aiResult || !aiResult.subject || !aiResult.body) {
    return fallback;
  }

  return {
    subject: sanitizeText(aiResult.subject, 120) || fallback.subject,
    body: sanitizeEmailBody(aiResult.body, 2500) || fallback.body,
    followUpBody: sanitizeEmailBody(aiResult.followUpBody || fallback.followUpBody, 1200),
  };
}

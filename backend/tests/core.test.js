import assert from 'node:assert/strict';
import test from 'node:test';
import { decryptTokenPayload, encryptTokenPayload } from '../src/config/crypto.js';
import { resolveSafeDeliveryEnvelope } from '../src/services/emailService.js';
import { extractFactsDeterministic, lintEmailDraft } from '../src/services/llmService.js';
import {
  buildFounderEmbeddingText,
  buildUserEmbeddingText,
  computeTextEmbedding,
  scoreFounderMatch,
} from '../src/services/matchingService.js';

test('SAFE_MODE strictly redirects delivery to user email and tags subject', () => {
  const envelope = resolveSafeDeliveryEnvelope({
    intendedRecipient: 'harshil@razorpay.com',
    userEmail: 'aarav.kulkarni@iitb.ac.in',
    subject: 'Backend Engineer — Go & PostgreSQL',
    safeMode: true,
    testRecipientEmail: '',
  });

  assert.equal(envelope.to, 'aarav.kulkarni@iitb.ac.in');
  assert.equal(envelope.intendedRecipient, 'harshil@razorpay.com');
  assert.equal(envelope.safeModeApplied, true);
  assert.ok(envelope.subject.startsWith('[TEST - Intended for: harshil@razorpay.com] '));
});

test('SAFE_MODE respects explicit TEST_RECIPIENT_EMAIL override', () => {
  const envelope = resolveSafeDeliveryEnvelope({
    intendedRecipient: 'tanmai@hasura.io',
    userEmail: 'aarav@iitb.ac.in',
    subject: 'Quick note',
    safeMode: true,
    testRecipientEmail: 'sandbox@relay.test',
  });

  assert.equal(envelope.to, 'sandbox@relay.test');
  assert.equal(envelope.subject, '[TEST - Intended for: tanmai@hasura.io] Quick note');
});

test('Hybrid matching scores alma mater, focus overlap, open role, and hub accurately', () => {
  const user = {
    profile: {
      education: ['IIT Bombay'],
      pastCompanies: ['Razorpay'],
      skills: ['Python', 'Node.js', 'LLMs'],
      projects: ['Built an AI agent runner'],
      interests: ['AI Infrastructure', 'Developer Tools'],
      city: 'Bengaluru',
      targetRole: 'Founding Systems Engineer',
    },
  };
  user.embedding = computeTextEmbedding(buildUserEmbeddingText(user.profile));

  const startup = {
    name: 'Composio',
    sector: 'AI',
    stage: 'Seed',
    city: 'Bengaluru',
    description: 'Tool-calling integration layer for AI agents.',
    openRoles: [{ title: 'Founding Systems Engineer — Agent Runtime', location: 'Bengaluru' }],
  };

  const founder = {
    name: 'Soham Ganatra',
    role: 'Co-founder & CEO',
    bio: 'IIT Bombay alumnus building AI agent tooling.',
    educationTags: ['IIT Bombay'],
    pastCompanies: ['Rubrik'],
    interestTags: ['AI Infrastructure', 'Developer Tools', 'LLMs'],
    city: 'Bengaluru',
  };
  founder.embedding = computeTextEmbedding(buildFounderEmbeddingText(founder, startup));

  const result = scoreFounderMatch(user, founder, startup);
  assert.ok(result.matchScore >= 85 && result.matchScore <= 99, `Expected high score, got ${result.matchScore}`);
  assert.ok(result.matchReasons.length >= 2);
  assert.ok(result.matchReasons.some((r) => r.includes('IIT Bombay')));
});

test('Deliverability linter counts words, reading time, and flags spam buzzwords', () => {
  const cleanBody = Array.from({ length: 75 }, () => 'builder').join(' ');
  const cleanResult = lintEmailDraft({ subject: 'Quick note on SigNoz', body: cleanBody });
  assert.equal(cleanResult.wordCount, 75);
  assert.equal(cleanResult.wordCountStatus, 'ideal');
  assert.equal(cleanResult.flaggedBuzzwords.length, 0);
  assert.ok(cleanResult.readingTimeSec >= 15);

  const spamResult = lintEmailDraft({
    subject: 'Disruptive 10x rockstar synergy',
    body: 'Let us circle back to leverage this revolutionary paradigm.',
  });
  assert.ok(spamResult.flaggedBuzzwords.includes('synergy'));
  assert.ok(spamResult.flaggedBuzzwords.includes('disruptive'));
  assert.ok(spamResult.flaggedBuzzwords.includes('rockstar'));
});

test('AES-256-GCM token encryption round-trips cleanly', () => {
  const original = { access_token: 'ya29.sample', refresh_token: '1//refresh', expires_at: 123456789 };
  const encrypted = encryptTokenPayload(original);
  assert.ok(typeof encrypted === 'string' && encrypted.split(':').length === 3);
  const decrypted = decryptTokenPayload(encrypted);
  assert.deepEqual(decrypted, original);
});

test('Deterministic resume extractor pulls colleges, companies, and skills', () => {
  const sampleResume = `
    Aarav Kulkarni — Bengaluru
    Education: B.Tech Computer Science, IIT Bombay
    Experience: Backend Intern at Razorpay
    Skills: Go, Node.js, PostgreSQL, Docker, Distributed Systems
    Built a high-throughput webhook queue in Go for payment notifications.
  `;
  const facts = extractFactsDeterministic(sampleResume, { city: 'Bengaluru' });
  assert.ok(facts.education.includes('IIT Bombay'));
  assert.ok(facts.pastCompanies.includes('Razorpay'));
  assert.ok(facts.skills.includes('Go'));
  assert.ok(facts.skills.includes('PostgreSQL'));
  assert.equal(facts.city, 'Bengaluru');
});

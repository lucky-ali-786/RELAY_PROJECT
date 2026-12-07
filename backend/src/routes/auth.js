import express from 'express';
import jwt from 'jsonwebtoken';
import { encryptTokenPayload } from '../config/crypto.js';
import { config } from '../config/env.js';
import { FoundersRepo, OutreachRepo, UsersRepo } from '../config/repository.js';
import {
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
  signSessionToken,
} from '../middleware/security.js';
import {
  buildUserEmbeddingText,
  computeTextEmbedding,
  scoreFounderMatch,
} from '../services/matchingService.js';

const router = express.Router();

function publicUser(user) {
  if (!user) return null;
  return {
    id: String(user._id),
    email: user.email,
    name: user.name,
    avatar: user.avatar || '',
    isDemo: Boolean(user.isDemo),
    onboardingCompleted: Boolean(user.onboardingCompleted),
    profile: {
      education: user.profile?.education || [],
      pastCompanies: user.profile?.pastCompanies || [],
      skills: user.profile?.skills || [],
      projects: user.profile?.projects || [],
      interests: user.profile?.interests || [],
      city: user.profile?.city || '',
      targetRole: user.profile?.targetRole || '',
      resumeFileName: user.profile?.resumeFileName || '',
    },
  };
}

function getSafeDeliveryInfo(user) {
  return {
    safeMode: config.safeMode,
    testDeliveryTarget: config.safeMode
      ? config.testRecipientEmail || user?.email || ''
      : '',
    demoFastFollowUp: config.demoFastFollowUp,
    googleOAuthConfigured: Boolean(config.googleClientId && config.googleClientSecret),
  };
}

async function seedDemoOutreachIfEmpty(demoUser) {
  const existing = await OutreachRepo.findByUser(demoUser._id);
  if (existing.length > 0) return;

  const founders = await FoundersRepo.findAllWithStartup();
  const findByEmail = (email) => founders.find((f) => f.inferredEmail === email);

  const composioFounder = findByEmail('soham@composio.dev');
  const signozFounder = findByEmail('pranay@signoz.io');
  const hasuraFounder = findByEmail('tanmai@hasura.io');

  if (composioFounder && composioFounder.startup) {
    const scored = scoreFounderMatch(demoUser, composioFounder, composioFounder.startup);
    await OutreachRepo.create({
      userId: demoUser._id,
      founderId: composioFounder._id,
      startupId: composioFounder.startup._id,
      matchScore: scored.matchScore,
      matchReasons: scored.matchReasons,
      usedFacts: scored.sharedFacts,
      tone: 'DIRECT_BUILDER',
      subject: 'Founding Systems Engineer — IIT Bombay / Node.js & Go builder',
      body: [
        'Hi Soham,',
        '',
        'Fellow IIT Bombay alum here — been following Composio closely as you build the tool-calling layer for AI agents.',
        '',
        'Recently I built a distributed job scheduler in Go and Node.js handling 40k webhooks/min, and previously interned on core checkout reliability at Razorpay. Saw you are hiring for Founding Systems Engineer and wanted to reach out directly.',
        '',
        'Happy to send a short repo walkthrough or grab 10 minutes this week if helpful.',
        '',
        'Best,',
        'Aarav Kulkarni',
      ].join('\n'),
      followUpEnabled: true,
      followUpDelayDays: 3,
      followUpBody:
        'Hi Soham, just floating this back up in case it got buried. Happy to share a quick benchmark of the webhook runner I built if relevant for Composio.',
      followUpStatus: 'NONE',
      status: 'DRAFT',
      intendedRecipient: composioFounder.inferredEmail,
    });
  }

  if (signozFounder && signozFounder.startup) {
    const scored = scoreFounderMatch(demoUser, signozFounder, signozFounder.startup);
    await OutreachRepo.create({
      userId: demoUser._id,
      founderId: signozFounder._id,
      startupId: signozFounder.startup._id,
      matchScore: scored.matchScore,
      matchReasons: scored.matchReasons,
      usedFacts: scored.sharedFacts,
      tone: 'DIRECT_BUILDER',
      subject: 'Distributed Systems Engineer — OpenTelemetry & Go',
      body: [
        'Hi Pranay,',
        '',
        'Been following SigNoz and the ClickHouse migration write-ups closely — love how lean the OpenTelemetry ingestion path is.',
        '',
        'I am a final-year CS student at IIT Bombay (ex-Razorpay intern) working on high-throughput telemetry collectors in Go and PostgreSQL. Saw the Distributed Systems role in Bengaluru and wanted to say hello.',
        '',
        'Open to a quick 10-minute chat next week?',
        '',
        'Best,',
        'Aarav Kulkarni',
      ].join('\n'),
      followUpEnabled: true,
      followUpDelayDays: 3,
      followUpBody:
        'Hi Pranay, following up briefly on my note about the Distributed Systems role at SigNoz. Happy to share a small OpenTelemetry exporter I wrote in Go.',
      followUpStatus: 'SCHEDULED',
      status: 'SENT',
      sentAt: new Date(Date.now() - 28 * 60 * 60 * 1000).toISOString(),
      actualRecipient: config.testRecipientEmail || demoUser.email,
      intendedRecipient: signozFounder.inferredEmail,
    });
  }

  if (hasuraFounder && hasuraFounder.startup) {
    const scored = scoreFounderMatch(demoUser, hasuraFounder, hasuraFounder.startup);
    await OutreachRepo.create({
      userId: demoUser._id,
      founderId: hasuraFounder._id,
      startupId: hasuraFounder.startup._id,
      matchScore: scored.matchScore,
      matchReasons: scored.matchReasons,
      usedFacts: scored.sharedFacts,
      tone: 'WARM_PEER',
      subject: 'Quick note on Hasura query planner & PostgreSQL',
      body: [
        'Hi Tanmai,',
        '',
        'Hope your week in Bengaluru is going well. Been reading through Hasura engine notes on federated SQL planning.',
        '',
        'I have spent the past year building PostgreSQL query tooling and distributed backends in Go and Node.js at IIT Bombay. Would love to learn how the team is evolving the new compiler.',
        '',
        'Warm regards,',
        'Aarav Kulkarni',
      ].join('\n'),
      followUpEnabled: false,
      followUpDelayDays: 5,
      followUpBody:
        'Hi Tanmai, wanted to gently bump my note from earlier this week in case you have a moment.',
      followUpStatus: 'NONE',
      status: 'FAILED',
      intendedRecipient: hasuraFounder.inferredEmail,
      errorMessage: 'The mail server temporarily did not respond. Review the draft and retry when ready.',
      dlqRecordedAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
    });
  }
}

router.get('/api/auth/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const cookieToken = req.cookies?.relay_session || null;
    const token = bearer || cookieToken;

    if (!token) {
      return res.json({
        authenticated: false,
        user: null,
        ...getSafeDeliveryInfo(null),
      });
    }

    const decoded = jwt.verify(token, config.jwtSecret);
    const user = await UsersRepo.findById(decoded.sub);
    if (!user) {
      return res.json({
        authenticated: false,
        user: null,
        ...getSafeDeliveryInfo(null),
      });
    }

    return res.json({
      authenticated: true,
      user: publicUser(user),
      ...getSafeDeliveryInfo(user),
    });
  } catch {
    return res.json({
      authenticated: false,
      user: null,
      ...getSafeDeliveryInfo(null),
    });
  }
});

router.post('/api/auth/demo', async (req, res) => {
  try {
    const demoEmail = 'aarav.kulkarni@iitb.ac.in';
    let user = await UsersRepo.findByEmail(demoEmail);

    if (!user) {
      const demoProfile = {
        education: ['IIT Bombay'],
        pastCompanies: ['Razorpay'],
        skills: ['Go', 'Node.js', 'PostgreSQL', 'Distributed Systems', 'React', 'Python'],
        projects: [
          'Built a fault-tolerant webhook scheduler handling 40k events/min in Go and PostgreSQL',
          'Shipped an open-source OpenTelemetry log tailing CLI for local microservice debugging',
        ],
        interests: ['Distributed Systems', 'AI Infrastructure', 'Developer Tools', 'FinTech', 'Open Source'],
        city: 'Bengaluru',
        targetRole: 'Looking for Founding Backend or Systems Engineering roles at early-stage Indian startups in Bengaluru.',
        resumeFileName: 'Aarav_Kulkarni_IITB_Resume.pdf',
        rawCvText: '',
      };

      user = await UsersRepo.create({
        email: demoEmail,
        name: 'Aarav Kulkarni',
        avatar: '/avatars/rohan.jpg',
        isDemo: true,
        onboardingCompleted: true,
        profile: demoProfile,
        embedding: computeTextEmbedding(buildUserEmbeddingText(demoProfile)),
      });
    }

    await seedDemoOutreachIfEmpty(user);

    const token = signSessionToken(user);
    setSessionCookie(req, res, token);

    return res.json({
      authenticated: true,
      token,
      user: publicUser(user),
      ...getSafeDeliveryInfo(user),
    });
  } catch (err) {
    console.error('Demo login error:', err);
    return res.status(500).json({ error: 'Could not start the demo workspace right now.' });
  }
});

router.get('/api/auth/google/url', (req, res) => {
  if (!config.googleClientId || !config.googleClientSecret) {
    return res.json({
      configured: false,
      message: 'Google sign-in is not configured in this preview environment. Use "Continue as Demo User" to explore immediately.',
    });
  }

  const redirectUri = `${config.apiUrl}/api/auth/google/callback`;
  const state = jwt.sign({ nonce: Date.now() }, config.jwtSecret, { expiresIn: '10m' });

  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'offline',
    prompt: 'consent',
    state,
  });

  return res.json({
    configured: true,
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    redirectUri,
  });
});

async function handleGoogleCallback(req, res) {
  try {
    const { code, state } = req.query;
    if (!code || !state) {
      return res.status(400).send('<p>Sign-in could not be completed. You may close this window.</p>');
    }

    jwt.verify(String(state), config.jwtSecret);

    const redirectUri = `${config.apiUrl}/api/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(code),
        client_id: config.googleClientId,
        client_secret: config.googleClientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      return res.status(400).send('<p>Could not verify your Google account. Please close this window and try again.</p>');
    }

    const tokenData = await tokenRes.json();
    const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!profileRes.ok) {
      return res.status(400).send('<p>Could not load your Google profile. Please try again.</p>');
    }

    const gProfile = await profileRes.json();
    const encryptedTokens = encryptTokenPayload({
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token || null,
      expires_at: Date.now() + (Number(tokenData.expires_in) || 3600) * 1000,
    });

    let user = await UsersRepo.findByGoogleId(gProfile.id);
    if (!user) {
      user = await UsersRepo.findByEmail(gProfile.email);
    }

    if (!user) {
      user = await UsersRepo.create({
        googleId: gProfile.id,
        email: gProfile.email,
        name: gProfile.name || gProfile.email.split('@')[0],
        avatar: gProfile.picture || '',
        isDemo: false,
        onboardingCompleted: false,
        googleTokensEncrypted: encryptedTokens,
      });
    } else {
      user = await UsersRepo.updateById(user._id, {
        googleId: gProfile.id,
        name: gProfile.name || user.name,
        avatar: gProfile.picture || user.avatar,
        googleTokensEncrypted: encryptedTokens,
      });
    }

    const sessionToken = signSessionToken(user);
    setSessionCookie(req, res, sessionToken);

    const safePayload = JSON.stringify({
      type: 'OAUTH_AUTH_SUCCESS',
      token: sessionToken,
    });
    const safeClientRedirect = JSON.stringify(config.clientUrl);

    return res.send(`<!doctype html>
<html>
  <body style="font-family: system-ui, sans-serif; padding: 32px; color: #FAFAFA; background: #09090B;">
    <p>Signed in to Relay. Redirecting...</p>
    <script>
      if (window.opener) {
        window.opener.postMessage(${safePayload}, '*');
        window.close();
      } else {
        window.location.href = ${safeClientRedirect};
      }
    </script>
  </body>
</html>`);
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    return res.status(400).send('<p>Sign-in expired or could not be verified. Please close this window and try again.</p>');
  }
}

router.get(
  ['/api/auth/google/callback', '/api/auth/google/callback/', '/auth/google/callback', '/auth/google/callback/'],
  handleGoogleCallback,
);

router.post('/api/auth/logout', requireAuth, (req, res) => {
  clearSessionCookie(req, res);
  return res.json({ ok: true });
});

export default router;
export { publicUser };

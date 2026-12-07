import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import sanitizeHtml from 'sanitize-html';
import { config } from '../config/env.js';
import { UsersRepo } from '../config/repository.js';

export const SESSION_COOKIE_NAME = 'relay_session';

export function sanitizeText(value, maxLength = 4000) {
  if (value === undefined || value === null) return '';
  const cleaned = sanitizeHtml(String(value), {
    allowedTags: [],
    allowedAttributes: {},
  });
  return cleaned.replace(/\r\n/g, '\n').trim().slice(0, maxLength);
}

export function sanitizeEmailBody(value, maxLength = 6000) {
  if (value === undefined || value === null) return '';
  const cleaned = sanitizeHtml(String(value), {
    allowedTags: [],
    allowedAttributes: {},
  });
  return cleaned.replace(/\r\n/g, '\n').trim().slice(0, maxLength);
}

export function sanitizeStringArray(arr, maxItems = 20, maxItemLength = 120) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const clean = sanitizeText(item, maxItemLength);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function createHelmetMiddleware() {
  return helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: config.isProd
          ? ["'self'"]
          : ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: [
          "'self'",
          config.apiUrl,
          config.clientUrl,
          'http://localhost:5000',
          'http://localhost:3000',
          'http://localhost:5173',
          'https:',
          'ws:',
          'wss:',
        ],
        frameAncestors: ["'self'"],
      },
    },
  });
}

export function requestTimeoutMiddleware(timeoutMs = 15000) {
  return (req, res, next) => {
    const timer = setTimeout(() => {
      if (!res.headersSent) {
        res.status(408).json({
          error: 'This request took too long to finish. Please try again.',
        });
      }
    }, timeoutMs);

    res.on('finish', () => clearTimeout(timer));
    res.on('close', () => clearTimeout(timer));
    next();
  };
}

export function createRateLimiters() {
  const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many requests in a short window. Please pause for a moment and try again.',
    },
  });

  const draftLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => (req.user?._id ? String(req.user._id) : ipKeyGenerator(req.ip)),
    message: {
      error: "You've reached the hourly drafting limit. Try again in a few minutes.",
    },
  });

  const sendLimiter = rateLimit({
    windowMs: 24 * 60 * 60 * 1000,
    max: 50,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => (req.user?._id ? String(req.user._id) : ipKeyGenerator(req.ip)),
    message: {
      error: "You've reached today's sending limit. Try again tomorrow.",
    },
  });

  return { globalLimiter, draftLimiter, sendLimiter };
}

export function signSessionToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      email: user.email,
      isDemo: Boolean(user.isDemo),
    },
    config.jwtSecret,
    { expiresIn: '7d' },
  );
}

export function setSessionCookie(req, res, token) {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    config.apiUrl.startsWith('https://');
  const cookieOpts = {
    httpOnly: true,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
  };
  if (isHttps) {
    cookieOpts.partitioned = true;
  }
  res.cookie(SESSION_COOKIE_NAME, token, cookieOpts);
}

export function clearSessionCookie(req, res) {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    config.apiUrl.startsWith('https://');
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    path: '/',
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
  });
}

export function verifyCsrfOrigin(req, res, next) {
  const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
  if (safeMethods.has(req.method)) return next();

  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'RelayClient') return next();

  const origin = req.headers.origin;
  if (!origin) return next();

  const host = req.headers['x-forwarded-host'] || req.headers.host;
  try {
    const originHost = new URL(origin).host;
    if (
      originHost === host ||
      origin === config.clientUrl ||
      origin === config.apiUrl ||
      origin === 'http://localhost:3000' ||
      origin === 'http://localhost:5173' ||
      origin === 'http://localhost:5000'
    ) {
      return next();
    }
  } catch {
    return res.status(403).json({ error: 'Request origin could not be verified.' });
  }

  return res.status(403).json({ error: 'Request origin is not permitted.' });
}

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const cookieToken = req.cookies?.[SESSION_COOKIE_NAME] || null;
    const token = bearerToken || cookieToken;

    if (!token) {
      return res.status(401).json({ error: 'Please sign in to continue.' });
    }

    const decoded = jwt.verify(token, config.jwtSecret);
    const user = await UsersRepo.findById(decoded.sub);
    if (!user) {
      return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    }

    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
}

export const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const isPdfMime = file.mimetype === 'application/pdf';
    const isPdfName = String(file.originalname || '').toLowerCase().endsWith('.pdf');
    if (isPdfMime || isPdfName) {
      cb(null, true);
    } else {
      cb(new Error('Please upload a PDF file (maximum 2 MB).'));
    }
  },
});

export function validatePdfMagicBytes(req, res, next) {
  if (!req.file || !req.file.buffer) {
    return res.status(400).json({ error: 'Please attach a PDF resume to upload.' });
  }
  const buf = req.file.buffer;
  const hasPdfHeader =
    buf.length >= 4 &&
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46;

  if (!hasPdfHeader) {
    return res.status(400).json({
      error: 'This file does not look like a valid PDF document. Please export your resume as a PDF and try again.',
    });
  }
  return next();
}
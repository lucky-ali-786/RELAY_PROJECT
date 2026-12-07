import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load backend/.env first, then fall back to project root .env (existing vars are never overwritten)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const ephemeralJwtSecret = crypto.randomBytes(32).toString('hex');
const ephemeralEncKey = crypto.randomBytes(32).toString('hex');

function parseBool(value, defaultValue) {
  if (value === undefined || value === null || value === '') return defaultValue;
  return String(value).toLowerCase() !== 'false';
}

const port = Number(process.env.PORT || 5000);

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port,
  apiUrl: (process.env.API_URL || `http://localhost:${port}`).replace(/\/$/, ''),
  clientUrl: (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, ''),

  safeMode: parseBool(process.env.SAFE_MODE, true),
  testRecipientEmail: (process.env.TEST_RECIPIENT_EMAIL || '').trim(),
  demoFastFollowUp: parseBool(process.env.DEMO_FAST_FOLLOWUP, true),

  mongodbUri: (process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/relay').trim(),
  redisUrl: (process.env.REDIS_URL || 'redis://127.0.0.1:6379').trim(),

  ollamaBaseUrl: (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, ''),
  ollamaModel: process.env.OLLAMA_MODEL || 'llama3.2:3b',

  jwtSecret:
    process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16
      ? process.env.JWT_SECRET
      : ephemeralJwtSecret,
  tokenEncryptionKey:
    process.env.TOKEN_ENCRYPTION_KEY && /^[0-9a-fA-F]{64}$/.test(process.env.TOKEN_ENCRYPTION_KEY)
      ? process.env.TOKEN_ENCRYPTION_KEY
      : ephemeralEncKey,
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),

  smtpHost: (process.env.SMTP_HOST || '').trim(),
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpUser: (process.env.SMTP_USER || '').trim(),
  smtpPass: (process.env.SMTP_PASS || '').trim(),
  smtpFrom: process.env.SMTP_FROM || 'Relay <hello@relay.local>',
  emailHttpApiUrl: (process.env.EMAIL_HTTP_API_URL || '').trim(),
  emailHttpApiKey: (process.env.EMAIL_HTTP_API_KEY || '').trim(),
};
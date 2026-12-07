import nodemailer from 'nodemailer';
import { config } from '../config/env.js';

let cachedTransporter = null;
let cachedTransportMode = 'local';

async function getTransporter() {
  if (cachedTransporter) {
    return { transporter: cachedTransporter, mode: cachedTransportMode };
  }

  if (config.smtpHost && config.smtpUser && config.smtpPass) {
    cachedTransporter = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpPort === 465,
      auth: {
        user: config.smtpUser,
        pass: config.smtpPass,
      },
    });
    cachedTransportMode = 'smtp';
    return { transporter: cachedTransporter, mode: cachedTransportMode };
  }

  try {
    const testAccount = await Promise.race([
      nodemailer.createTestAccount(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Ethereal timeout')), 3000)),
    ]);
    cachedTransporter = nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
    cachedTransportMode = 'ethereal';
    return { transporter: cachedTransporter, mode: cachedTransportMode };
  } catch {
    cachedTransporter = nodemailer.createTransport({
      jsonTransport: true,
    });
    cachedTransportMode = 'json-local';
    return { transporter: cachedTransporter, mode: cachedTransportMode };
  }
}

export function resolveSafeDeliveryEnvelope({
  intendedRecipient,
  userEmail,
  subject,
  safeMode = config.safeMode,
  testRecipientEmail = config.testRecipientEmail,
}) {
  const cleanIntended = String(intendedRecipient || '').trim();
  const cleanSubject = String(subject || '').trim();

  if (safeMode) {
    const safeTarget = testRecipientEmail || userEmail;
    if (!safeTarget) {
      throw new Error('Test mode requires your own email address before sending.');
    }
    const prefix = `[TEST - Intended for: ${cleanIntended}] `;
    const finalSubject = cleanSubject.startsWith('[TEST - Intended for:')
      ? cleanSubject
      : `${prefix}${cleanSubject}`;

    return {
      to: safeTarget,
      intendedRecipient: cleanIntended,
      subject: finalSubject,
      safeModeApplied: true,
    };
  }

  return {
    to: cleanIntended,
    intendedRecipient: cleanIntended,
    subject: cleanSubject,
    safeModeApplied: false,
  };
}

export async function sendEmailSafely({
  intendedRecipient,
  userEmail,
  subject,
  body,
  simulateFailure = false,
}) {
  if (simulateFailure) {
    throw new Error('The mail server temporarily rejected the connection. Please retry delivery.');
  }

  const envelope = resolveSafeDeliveryEnvelope({
    intendedRecipient,
    userEmail,
    subject,
  });

  if (config.emailHttpApiUrl && config.emailHttpApiKey) {
    const res = await fetch(config.emailHttpApiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.emailHttpApiKey}`,
      },
      body: JSON.stringify({
        from: config.smtpFrom,
        to: [envelope.to],
        subject: envelope.subject,
        text: body,
      }),
    });
    if (!res.ok) {
      throw new Error('Could not hand off this email to the mail provider.');
    }
    return {
      ...envelope,
      messageId: `http-${Date.now()}`,
      previewUrl: '',
      transportMode: 'http-api',
    };
  }

  const { transporter, mode } = await getTransporter();
  const info = await transporter.sendMail({
    from: config.smtpFrom,
    to: envelope.to,
    subject: envelope.subject,
    text: body,
  });

  const previewUrl = mode === 'ethereal' ? nodemailer.getTestMessageUrl(info) || '' : '';

  return {
    ...envelope,
    messageId: info.messageId || `relay-${Date.now()}`,
    previewUrl,
    transportMode: mode,
  };
}

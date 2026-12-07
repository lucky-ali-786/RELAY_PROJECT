import * as pdfParseModule from 'pdf-parse';
import { sanitizeText } from '../middleware/security.js';
import { extractFactsFromResume } from './llmService.js';

function extractFallbackPdfText(buffer) {
  const raw = buffer.toString('latin1');
  const matches = raw.match(/\(([^()\\]{3,160})\)/g) || [];
  const pieces = matches
    .map((m) => m.slice(1, -1))
    .filter((s) => /[a-zA-Z]{2,}/.test(s));
  return pieces.join(' ');
}

export async function parsePdfBuffer(buffer) {
  let rawText = '';

  try {
    if (typeof pdfParseModule.PDFParse === 'function') {
      const parser = new pdfParseModule.PDFParse({ data: buffer });
      const result = await parser.getText();
      rawText = result?.text || '';
      if (typeof parser.destroy === 'function') {
        await parser.destroy();
      }
    } else if (typeof pdfParseModule.default === 'function') {
      const result = await pdfParseModule.default(buffer);
      rawText = result?.text || '';
    }
  } catch {
    rawText = extractFallbackPdfText(buffer);
  }

  if (!rawText || rawText.trim().length < 12) {
    rawText = extractFallbackPdfText(buffer);
  }

  return sanitizeText(rawText, 12000);
}

export async function processResumePdf(buffer, hints = {}) {
  const rawCvText = await parsePdfBuffer(buffer);
  const extracted = await extractFactsFromResume(rawCvText, hints);
  return {
    rawCvText,
    extracted,
  };
}

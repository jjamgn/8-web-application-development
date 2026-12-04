import { createHash } from 'node:crypto';
import { Parser } from 'htmlparser2';
import sanitizeHtml from 'sanitize-html';
import { DomainError, hasVisibleText, LIMITS, readSendPayload } from '../../../contracts/index.js';
import type { PreparedMessage } from '../role-a.js';
import { requireAppropriateText } from './moderation.js';

function keepAbsoluteLink(_tag: string, attrs: Record<string, string>) {
  const href = attrs.href?.trim();
  const absolute = href && /^(?:https?:\/\/|mailto:)/i.test(href) && !/[\p{Cc}\\]/u.test(href) && URL.canParse(href);
  const attribs: Record<string, string> = {};
  if (absolute) attribs.href = href;
  return { tagName: 'a', attribs };
}

const policy: sanitizeHtml.IOptions = {
  allowedTags: ['p', 'br', 'strong', 'em', 'ul', 'ol', 'li', 'a'],
  allowedAttributes: { a: ['href'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
  nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'iframe', 'object', 'template', 'svg', 'math', 'video', 'audio'],
  transformTags: { b: 'strong', i: 'em', a: keepAbsoluteLink },
  // PostgreSQL text cannot store a NUL. Keep the original in the request fingerprint.
  textFilter: text => text.replaceAll('\0', ''),
};

function requireContentSize(body: string): void {
  if (Buffer.byteLength(body, 'utf8') > LIMITS.contentBytes) throw new DomainError('CONTENT_TOO_LARGE');
}

export function prepareMessage(payload: unknown, membership: { roomId: string; displayName: string }): PreparedMessage {
  const input = readSendPayload(payload);
  if (input.roomId !== membership.roomId) throw new DomainError('ROOM_MISMATCH');
  if (input.displayName !== membership.displayName) throw new DomainError('DISPLAY_NAME_MISMATCH');

  const { format, version, body: originalBody } = input.content;
  requireContentSize(originalBody);
  const sanitized = sanitizeHtml(originalBody, policy);
  requireContentSize(sanitized);

  let hasText = false;
  let visibleText = '';
  const blockTags = new Set(['p', 'br', 'ul', 'ol', 'li']);
  const parser = new Parser({
    ontext: text => { hasText ||= hasVisibleText(text); visibleText += text; },
    onopentag: tag => { if (blockTags.has(tag)) visibleText += ' '; },
    onclosetag: tag => { if (blockTags.has(tag)) visibleText += ' '; },
  });
  parser.end(sanitized);
  if (!hasText && input.imageId === null) throw new DomainError('EMPTY_MESSAGE');
  requireAppropriateText(visibleText);

  const fingerprint = [input.roomId, input.displayName, format, version, originalBody, input.imageId];
  const requestHash = createHash('sha256').update(JSON.stringify(fingerprint), 'utf8').digest('hex');
  return { ...input, content: { format, version, body: hasText ? sanitized : '' }, requestHash };
}

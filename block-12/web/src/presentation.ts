import type { CSSProperties } from 'react';
import type { MessageDto } from './protocol';
const palette = [
  ['#ede0fa','#653992'], ['#ffe2ce','#844425'], ['#d8eee4','#285e46'],
  ['#dce8ff','#345586'], ['#fae0eb','#883b5b'], ['#f6edc9','#6b5a1f'],
];
export function senderStyle(connectionId?: string): CSSProperties {
  if (!connectionId) return { '--sender-bg': '#eeeaf1', '--sender-ink': '#61596d' } as CSSProperties;
  let hash = 2166136261;
  for (const char of connectionId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const [background, ink] = palette[(hash >>> 0) % palette.length];
  return { '--sender-bg': background, '--sender-ink': ink } as CSSProperties;
}
export function continuesGroup(previous: MessageDto | undefined, message: MessageDto, unresolvedId?: string): boolean {
  if (!previous || !message.connectionId || previous.connectionId !== message.connectionId ||
      previous.roomId !== message.roomId || previous.displayName !== message.displayName ||
      previous.clientMessageId === unresolvedId || message.clientMessageId === unresolvedId ||
      BigInt(message.seq) !== BigInt(previous.seq) + 1n) return false;
  const interval = Date.parse(message.createdAt) - Date.parse(previous.createdAt);
  return interval >= 0 && interval <= 5 * 60_000;
}

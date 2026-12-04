import { DomainError } from '../../../contracts/index.js';

// Deliberately avoid ambiguous unaccented words such as "lon", "buoi", "du", "cac".
// This is a local, deterministic policy; extend these lists as the group's rules evolve.
export const BLOCKED_PHRASES = [
  'địt mẹ', 'đụ mẹ', 'đụ má', 'địt con mẹ', 'con cặc', 'con đĩ', 'cái lồn',
  'đéo', 'vcl', 'vkl', 'đcm', 'dcm', 'đmm', 'dmm', 'fuck', 'fucking', 'bitch',
  'giết', 'máu', 'đâm chết', 'đập chết',
  'đập mày', 'bắn chết', 'kill you', 'shoot you', 'i will kill',
] as const;

const leet: Record<string, string> = { '@': 'a', '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't' };
function fold(text: string): string {
  return text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd').replace(/\p{Default_Ignorable_Code_Point}/gu, '')
    .replace(/[@013457]/g, char => leet[char] ?? char);
}

// Match complete words/phrases, allowing punctuation or spaces between letters.
// Boundaries prevent short slang from matching inside unrelated longer words.
const patterns = BLOCKED_PHRASES.map(phrase => {
  const letters = fold(phrase).replace(/[^a-z]/g, '');
  return new RegExp(`(?:^|[^a-z0-9])${[...letters].join('[^a-z0-9]*')}(?=$|[^a-z0-9])`);
});
const accentedWords = /(?:^|[^\p{L}\p{N}])(?:cặc|lồn|địt|đụ|đĩ)(?=$|[^\p{L}\p{N}])/u;

export function requireAppropriateText(text: string): void {
  const canonical = text.normalize('NFKC').toLowerCase().replace(/\p{Default_Ignorable_Code_Point}/gu, '');
  const folded = fold(text);
  if (accentedWords.test(canonical) || patterns.some(pattern => pattern.test(folded))) {
    throw new DomainError('CONTENT_BLOCKED');
  }
}

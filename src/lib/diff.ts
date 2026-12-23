import { diffArrays } from 'diff';

export interface TextPart {
  value: string;
  added?: boolean;
  removed?: boolean;
}

const TOKEN_RE = /[\u3400-\u9fff\uf900-\ufaff]|[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*|\s+|[^\s]/gu;

/**
 * Chinese characters are split individually, while Latin words and numbers stay
 * together. This gives precise inline highlights for mixed Chinese/English
 * Office documents without turning an entire paragraph into one changed token.
 */
export function tokenize(text: string): string[] {
  return text.match(TOKEN_RE) ?? [];
}

export function diffText(oldText: string, newText: string): TextPart[] {
  if (oldText === newText) return oldText ? [{ value: oldText }] : [];
  if (!oldText) return newText ? [{ value: newText, added: true }] : [];
  if (!newText) return oldText ? [{ value: oldText, removed: true }] : [];

  // Extremely long cell values are highlighted as a whole to keep the UI snappy.
  if (oldText.length + newText.length > 12000) {
    return [
      { value: oldText, removed: true },
      { value: newText, added: true },
    ];
  }
  return diffArrays(tokenize(oldText), tokenize(newText)).map((part) => ({
    value: part.value.join(''),
    ...(part.added ? { added: true } : {}),
    ...(part.removed ? { removed: true } : {}),
  }));
}

export interface TextSegment {
  value: string;
  kind: 'equal' | 'added' | 'removed';
}

/** Parts to show on one side of a two-pane comparison. */
export function sideSegments(parts: TextPart[], side: 'old' | 'new'): TextSegment[] {
  const result: TextSegment[] = [];
  for (const part of parts) {
    if (side === 'old') {
      if (part.added) continue;
      result.push({ value: part.value, kind: part.removed ? 'removed' : 'equal' });
    } else {
      if (part.removed) continue;
      result.push({ value: part.value, kind: part.added ? 'added' : 'equal' });
    }
  }
  return result;
}

/** Normalised bigram multiset, used only for similarity scoring. */
function bigrams(text: string): Map<string, number> {
  const normalized = text.replace(/\s+/g, '').toLowerCase();
  const map = new Map<string, number>();
  if (!normalized) return map;
  if (normalized.length === 1) {
    map.set(normalized, 1);
    return map;
  }
  for (let i = 0; i < normalized.length - 1; i += 1) {
    const gram = normalized.slice(i, i + 2);
    map.set(gram, (map.get(gram) ?? 0) + 1);
  }
  return map;
}

/**
 * Dice similarity over character bigrams. Values are in [0, 1].
 * Bigrams work well for both Chinese text and Latin words.
 */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const left = bigrams(a);
  const right = bigrams(b);
  if (left.size === 0 || right.size === 0) return 0;

  let leftTotal = 0;
  let rightTotal = 0;
  for (const count of left.values()) leftTotal += count;
  for (const count of right.values()) rightTotal += count;

  let overlap = 0;
  for (const [gram, count] of left) {
    const other = right.get(gram);
    if (other) overlap += Math.min(count, other);
  }
  return (2 * overlap) / (leftTotal + rightTotal);
}

export function clampSimilarity(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/** Short, single-line preview for sidebars and report lists. */
export function snippetOf(text: string, max = 78): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, max - 1)}…`;
}

import { vacancyLimits } from './vacancy';

const folded = (value: string) => value.normalize('NFKC').replace(/\s+/gu, '').toLowerCase();

/** Keep the original wording from both the static read and later rendered sections. */
export function combineWebText(initial: string, rendered: string) {
  const a = initial.trim(),
    b = rendered.trim();
  if (!a || !b) return a || b;
  const visible = folded(b),
    existing = folded(a);
  if (existing.includes(visible)) return a;
  if (visible.includes(existing)) return b;
  const extra = b.split(/\n/).filter((line) => line.trim() && !existing.includes(folded(line)));
  const merged = [a, ...extra].join('\n\n');
  if (merged.length > vacancyLimits.body) throw Error('网页文字超过 200,000 字符，请分段整理。');
  return merged;
}

/** OCR reads a viewport, including headers, so differences are suggestions, never source facts. */
export function screenshotDifferences(text: string, body: string) {
  const source = folded(body);
  const seen = new Set<string>();
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => {
      const normalized = folded(line);
      if (normalized.length < 4 || source.includes(normalized) || seen.has(normalized))
        return false;
      seen.add(normalized);
      return true;
    });
}

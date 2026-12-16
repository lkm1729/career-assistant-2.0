export interface PlaceholderPart {
  text: string;
  needsConfirmation: boolean;
}

export function splitPlaceholders(text: string): PlaceholderPart[] {
  const parts: PlaceholderPart[] = [];
  const pattern = /\[[^\[\]\r\n]+\]/g;
  let previous = 0;

  for (const match of text.matchAll(pattern)) {
    const index = match.index;
    if (index > previous)
      parts.push({ text: text.slice(previous, index), needsConfirmation: false });
    parts.push({ text: match[0], needsConfirmation: true });
    previous = index + match[0].length;
  }

  if (previous < text.length || !parts.length)
    parts.push({ text: text.slice(previous), needsConfirmation: false });
  return parts;
}

/** Detect markers across formatting runs while preserving each run's attributes. */
export function splitPlaceholderRuns<T extends { text: string }>(
  runs: T[],
): (T & PlaceholderPart)[] {
  const parts = splitPlaceholders(runs.map((run) => run.text).join(''));
  const output: (T & PlaceholderPart)[] = [];
  let partIndex = 0;
  let partOffset = 0;
  for (const run of runs) {
    let offset = 0;
    while (offset < run.text.length) {
      const part = parts[partIndex];
      const length = Math.min(run.text.length - offset, part.text.length - partOffset);
      output.push({
        ...run,
        text: run.text.slice(offset, offset + length),
        needsConfirmation: part.needsConfirmation,
      });
      offset += length;
      partOffset += length;
      if (partOffset === part.text.length) {
        partIndex++;
        partOffset = 0;
      }
    }
  }
  return output;
}

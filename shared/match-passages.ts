/** Short inputs are easier to quote directly. Long inputs are sent once, as
 * verbatim passages with compact, source-bound handles for the model to copy. */
export function matchPassages(sourceId: string, text: string) {
  if (text.length < 360) return text;
  const chunks: { ref: string; text: string }[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + 280, text.length);
    if (end < text.length) {
      const slice = text.slice(start + 90, end);
      const boundary = Math.max(
        slice.lastIndexOf('\n'),
        slice.lastIndexOf('。'),
        slice.lastIndexOf('. '),
      );
      if (boundary >= 0) end = start + 91 + boundary;
      if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    }
    const passage = text.slice(start, end);
    start = end;
    let hash = 2166136261;
    for (const char of sourceId + '\n' + passage)
      hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
    chunks.push({
      ref: '@q' + (chunks.length + 1) + '-' + (hash >>> 0).toString(36),
      text: passage,
    });
  }
  return chunks;
}

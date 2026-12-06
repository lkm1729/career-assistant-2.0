import type { Root, RootContent, PhrasingContent } from 'mdast';
import { externalLink } from '../shared/letter-print';

function contactNodes(value: string): PhrasingContent[] {
  const result: PhrasingContent[] = [];
  let end = 0;
  for (const match of value.matchAll(
    /(?:https?:\/\/[^\s<>"，。；、）]+|[\w.%+-]+@[\w.-]+\.[a-z]{2,}|\b(?:www\.[a-z\d-]+(?:\.[a-z\d-]+)+|(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+(?:com|org|net|edu|io|dev|me|ai|hk|cn|uk|tech))\b(?:\/[^\s<>"，。；、）]*)?)/gi,
  )) {
    let text = match[0].replace(/[.,;:!?}\]]+$/, '');
    while (text.endsWith(')') && text.split(')').length > text.split('(').length)
      text = text.slice(0, -1);
    const target = /^https?:/i.test(text)
      ? text
      : text.includes('@') && !text.includes('/')
        ? 'mailto:' + text
        : 'https://' + text;
    const href = externalLink(target);
    if (!href) continue;
    if (match.index > end) result.push({ type: 'text', value: value.slice(end, match.index) });
    result.push({ type: 'link', url: href, children: [{ type: 'text', value: text }] });
    end = match.index + text.length;
  }
  if (end < value.length) result.push({ type: 'text', value: value.slice(end) });
  return result;
}

/** Link visible contact text only. Keep explicit Markdown link labels and code intact. */
export function contactLinks() {
  return (root: Root) => {
    function visit(node: Root | RootContent) {
      if (node.type === 'link' || node.type === 'linkReference' || !('children' in node)) return;
      node.children.forEach(visit);
      if (['paragraph', 'heading', 'strong', 'emphasis'].includes(node.type)) {
        const parent = node as Extract<
          RootContent,
          { type: 'paragraph' | 'heading' | 'strong' | 'emphasis' }
        >;
        parent.children = parent.children.flatMap((child) =>
          child.type === 'text' ? contactNodes(child.value) : [child],
        );
      }
    }
    visit(root);
  };
}

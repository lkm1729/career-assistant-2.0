import type { Element, ElementContent, Root, RootContent, Text } from 'hast';
import type { Plugin } from 'unified';
import { splitPlaceholderRuns } from '../shared/placeholders';

const blockTags = new Set([
  'p',
  'div',
  'li',
  'ul',
  'ol',
  'blockquote',
  'pre',
  'table',
  'thead',
  'tbody',
  'tr',
  'td',
  'th',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'br',
]);

function highlight(parent: Root | Element) {
  const runs: { text: string; node?: Text }[] = [];
  function collect(node: RootContent | ElementContent) {
    if (node.type === 'text') runs.push({ text: node.value, node });
    if (node.type !== 'element') return;
    if (blockTags.has(node.tagName)) {
      highlight(node);
      runs.push({ text: '\n' });
    } else node.children.forEach(collect);
  }
  parent.children.forEach(collect);
  const replacements = new Map<Text, ElementContent[]>();
  for (const part of splitPlaceholderRuns(runs)) {
    if (!part.node) continue;
    const children = replacements.get(part.node) ?? [];
    children.push(
      part.needsConfirmation
        ? {
            type: 'element',
            tagName: 'span',
            properties: { className: ['needs-confirmation'], title: '待你确认并填写' },
            children: [{ type: 'text', value: part.text }],
          }
        : { type: 'text', value: part.text },
    );
    replacements.set(part.node, children);
  }
  function replace(node: { children: RootContent[] }) {
    node.children = node.children.flatMap<RootContent>((child) => {
      if (child.type === 'text') return replacements.get(child) ?? [child];
      if (child.type === 'element' && !blockTags.has(child.tagName)) replace(child);
      return [child];
    });
  }
  replace(parent);
}

const bracketPlaceholderPlugin: Plugin<[], Root> = () => highlight;
export default bracketPlaceholderPlugin;

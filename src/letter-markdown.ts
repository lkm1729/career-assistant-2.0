import { fromMarkdown } from 'mdast-util-from-markdown';
import type { RootContent, PhrasingContent, Definition } from 'mdast';
import { externalLink, styleLetter, type LetterRun } from '../shared/letter-print';
import type { PrintBlock } from '../shared/print-document';
import { isCvContactHeading, isCvIntroHeading } from '../shared/writing-format';
import { contactLinks } from './contact-links';

// Preserve the same inline marks in the workbench, A4 preview, PDF and Word.
export function markdownBlocks(markdown: string): PrintBlock[] {
  const root = fromMarkdown(markdown);
  contactLinks()(root);
  const definitions = new Map<string, Definition>();
  function index(node: RootContent) {
    if (node.type === 'definition' && !definitions.has(node.identifier))
      definitions.set(node.identifier, node);
    if ('children' in node) node.children.forEach(index);
  }
  root.children.forEach(index);

  function inline(node: PhrasingContent, style: Omit<LetterRun, 'text'>): LetterRun[] {
    if (node.type === 'html') return [];
    if (node.type === 'break') return [{ ...style, text: '\n' }];
    if (node.type === 'image' || node.type === 'imageReference')
      return [{ ...style, text: '[图片：' + (node.alt || '未加载') + ']' }];
    if ('value' in node) return [{ ...style, text: node.value.replace(/\r?\n/g, ' ') }];
    const marks = { ...style };
    if (node.type === 'strong') marks.bold = true;
    if (node.type === 'emphasis') marks.italic = true;
    if (node.type === 'link') marks.href = externalLink(node.url);
    if (node.type === 'linkReference')
      marks.href = externalLink(definitions.get(node.identifier)?.url ?? '');
    return 'children' in node ? node.children.flatMap((child) => inline(child, marks)) : [];
  }
  const blocks: PrintBlock[] = [];
  function collect(node: RootContent, marker?: string) {
    if (node.type === 'list') {
      node.children.forEach((item, i) =>
        item.children.forEach((child, j) =>
          collect(
            child,
            j === 0 ? (node.ordered ? String((node.start ?? 1) + i) + '.' : '•') : undefined,
          ),
        ),
      );
    } else if (node.type === 'blockquote') {
      node.children.forEach((child) => collect(child));
    } else if (node.type === 'thematicBreak') {
      blocks.push({ kind: 'hr', text: '' });
    } else if (node.type === 'code') {
      blocks.push({ kind: 'p', text: node.value });
    } else if (node.type === 'heading' || node.type === 'paragraph') {
      const kind =
        node.type === 'heading'
          ? (['h1', 'h2', 'h3'] as const)[Math.min(node.depth, 3) - 1]
          : marker
            ? 'li'
            : 'p';
      const runs = node.children.flatMap((child) => inline(child, {}));
      const text = runs.map((r) => r.text).join('');
      if (text.trim()) blocks.push({ kind, text, runs, ...(marker ? { marker } : {}) });
    }
  }
  root.children.forEach((node) => collect(node));
  return blocks;
}

export function letterBlocks(markdown: string): PrintBlock[] {
  return styleLetter(markdownBlocks(markdown));
}

export function resumeBlocks(markdown: string): PrintBlock[] {
  const blocks = markdownBlocks(markdown);
  const firstSection = blocks.findIndex((block, i) =>
    (block.kind === 'h2' || block.kind === 'h3' || (block.kind === 'h1' && i > 0)) &&
    !isCvContactHeading(block.text),
  );
  const introduction = blocks[firstSection];
  if (firstSection > 0 && introduction.kind === 'h2' && isCvIntroHeading(introduction.text)) {
    introduction.omitTopRule = true;
  }
  return blocks;
}
